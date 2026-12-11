// PixiJS로 아이소메트릭 오피스 맵과 미니미를 그리고, 내 이동(키보드/클릭)과 다른 사람 보간을 처리해요.
// 위치·충돌·길찾기·서버 검증은 모두 바닥 좌표(타일 x 32px)로 하고, 그릴 때만 iso.ts로 화면에 투영해요.
import { Application, CanvasSource, Container, Graphics, Rectangle, Sprite, Text, Texture, type FederatedPointerEvent } from "pixi.js";
import type { AvatarConfig } from "../shared/avatar";
import { FURNITURE, TILE, planPath, seatAt, tileBlocked, walkable, type Furniture } from "../shared/map";
import { MOVE_MAX_STEP_PX, MOVE_MIN_INTERVAL_MS, MOVE_SPEED, STATUS_LABEL, type Dir, type Emote, type Status, type TimerState, type UserState } from "../shared/protocol";
import { DIR_ROWS, FRAME_H, FRAME_W, WALK_CYCLE, buildAvatarSheet } from "../avatar/draw";
import { FURNITURE_ART } from "../assets/manifest";
import { ART_RES, cachedFurnitureArt, drawBackground } from "./art";
import { VIEW_H, VIEW_W, depthOf, toFloor, toScreen } from "./iso";
import { CLAP_FRAME_SEC, CLAP_SCALE, clapFrames, emoteCanvas } from "./emotes";
import { canvasMeasure, wrapWords } from "./textwrap";

const SPEED = MOVE_SPEED; // 바닥 px/s (서버 과속 검증과 같은 값)
const CHAR_SCALE = 1.5;
const SEND_INTERVAL = 100; // 초당 10회
const STEP_MARGIN_PX = 3; // 서버 한도(MOVE_MAX_STEP_PX)에서 반올림·여유로 남겨 두는 거리
const BUBBLE_MS = 5000;
const FONT = '"Gothic A1", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const SIT_LIFT = 9; // 앉으면 방석 높이만큼 올려 그려요
const STATUS_COLOR: Record<Status, number> = { focus: 0xff6b6b, away: 0x9aa3b2, chat: 0x3ccf7a };

/**
 * 캔버스마다 새 텍스처 소스를 만들어요(Texture.from은 같은 캔버스를 공유해서 한쪽이 destroy하면 다른 쪽도 깨져요).
 * 이 함수가 만든 텍스처의 주인은 호출한 쪽이라, 쓰고 나면 직접 destroy(true)로 GPU 메모리를 돌려줘야 해요.
 */
function ownTex(canvas: HTMLCanvasElement): Texture {
  return new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }) });
}

interface Avatar {
  id: string;
  isMe: boolean;
  x: number;
  y: number;
  tx: number; // 서버에서 받은 목표 위치(다른 사람)
  ty: number;
  dir: Dir;
  moving: boolean;
  status: Status;
  animT: number;
  frames: Texture[][]; // [dirRow][frame] (시트 한 장을 잘라 쓰는 하위 텍스처)
  /** 아바타 시트 원본 텍스처. 이 아바타가 주인이라 나가거나 다시 그릴 때 destroy해요. */
  sheet: Texture;
  /** 지금 그려진 모양(바뀌었는지 비교용) */
  avatarKey: string;
  sprite: Sprite;
  overlay: Container;
  nameTag: Text;
  /** 이름표 줄(상태 배지 + 이름). 머리 위에 떠요. */
  nameRow: Container;
  nameBg: Graphics;
  badge: Graphics;
  /** 뽀모도로 남은 시간 글자(이름 옆, 타이머가 있을 때만 보여요) */
  timerTag: Text;
  /** 뽀모도로: 이 화면 시계(performance.now) 기준 종료 시각. 서버에서 받은 "남은 시간"으로 계산해요. */
  timer?: { phase: "focus" | "break"; endsAt: number };
  timerSecs: number;
  /** 테스트용: 지금 배지가 보여 주는 상태 */
  badgeStatus: Status;
  bubble?: { node: Container; until: number; h: number; lines: string[] };
  emotes: { node: Sprite; t: number; frames?: Texture[] }[]; // frames는 씬이 공유하는 텍스처라 스프라이트가 destroy하지 않아요
}

const BUBBLE_FONT_SIZE = 12;
const BUBBLE_LINE_H = 17;
const BUBBLE_MAX_W = 168; // 글자 영역 최대 폭
const BUBBLE_MAX_LINES = 6;
const BUBBLE_PAD_X = 9;
const BUBBLE_PAD_Y = 6;
const BUBBLE_TAIL = 7;

export interface SceneCallbacks {
  onMove(x: number, y: number, dir: Dir, moving: boolean): void;
  onSeat(kind: "focus" | "chat"): void;
  onInteract(kind: "coffee"): void;
}

export class OfficeScene {
  app = new Application();
  private world = new Container();
  private ui = new Container();
  /** 테스트에서 읽을 수 있게 공개 */
  readonly avatars = new Map<string, Avatar>();
  private meId: string | null = null;
  private keys = new Set<string>();
  /** 가상 조이스틱이 가리키는 화면 방향(-1/0/1). 키보드가 눌려 있으면 키보드가 먼저예요. */
  private joy = { sx: 0, sy: 0 };
  private resizeObs: ResizeObserver | null = null;
  private path: [number, number][] = [];
  private lastSent = { x: -1, y: -1, dir: "down" as Dir, moving: false, at: 0 };
  private lastSeatKey = "";
  private steam: { node: Graphics; t: number }[] = [];
  private destroyed = false;
  private coffee = FURNITURE.find((f) => f.interactive === "coffee")!;
  private coffeeSprite: Sprite | null = null;
  private cb: SceneCallbacks;
  /** 씬이 주인인 공유 텍스처(배경·가구·이모트). 씬이 destroy될 때 한 번에 정리해요. */
  private shared: Texture[] = [];
  private furnitureTex = new Map<string, Texture>();
  private emoteTex = new Map<Emote, Texture[]>();
  /** 테스트용: 만들어진/해제된 아바타 시트 수 */
  private sheetsMade = 0;
  private sheetsFreed = 0;

  constructor(cb: SceneCallbacks) {
    this.cb = cb;
  }

  async init(host: HTMLElement) {
    await this.app.init({
      width: VIEW_W,
      height: VIEW_H,
      background: "#fff3f7",
      antialias: false,
      // 아이소 뷰는 넓어서 화면에 보이는 크기 x 기기 배율만큼만 그려요(글자는 선명하게, 소프트웨어 렌더링도 가볍게).
      resolution: this.targetResolution(host),
      autoDensity: true,
    });
    if (this.destroyed) {
      this.app.destroy(true);
      return;
    }
    const canvas = this.app.canvas;
    canvas.classList.add("office-canvas");
    canvas.setAttribute("aria-label", "오피스 맵. 방향키나 WASD로 움직이고 클릭하면 그곳으로 걸어가요.");
    host.appendChild(canvas);
    // 화면 회전·창 크기 변경으로 맵이 보이는 크기가 크게 바뀌면 그릴 해상도도 맞춰요(CSS 크기는 그대로 100%).
    this.resizeObs = new ResizeObserver(() => {
      const r = this.targetResolution(host);
      if (this.destroyed || !this.app.renderer || Math.abs(r - this.app.renderer.resolution) / this.app.renderer.resolution < 0.2) return;
      this.app.renderer.resize(VIEW_W, VIEW_H, r);
    });
    this.resizeObs.observe(host);

    const bgTex = ownTex(drawBackground());
    this.shared.push(bgTex);
    const bg = new Sprite(bgTex);
    bg.scale.set(1 / ART_RES);
    this.app.stage.addChild(bg);
    this.world.sortableChildren = true;
    this.app.stage.addChild(this.world, this.ui);

    for (const it of FURNITURE) this.addFurniture(it);

    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = new Rectangle(0, 0, VIEW_W, VIEW_H);
    this.app.stage.on("pointerdown", (e) => this.onPointer(e));
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.app.ticker.add((t) => this.tick(t.deltaMS / 1000));
  }

  /** 보이는 맵 폭 x 기기 배율만큼만 그려요(1~2배). */
  private targetResolution(host: HTMLElement) {
    return Math.min(2, Math.max(1, ((host.clientWidth || VIEW_W) * (window.devicePixelRatio || 1)) / VIEW_W));
  }

  /** 가상 조이스틱: 화면 방향 8방향(각 -1/0/1). 기존 이동 경로(stepMe)를 그대로 써서 서버 검증도 같아요. */
  setJoystick(sx: number, sy: number) {
    this.joy = { sx: Math.sign(sx), sy: Math.sign(sy) };
    if (sx || sy) this.path = []; // 클릭 이동 중이어도 조이스틱이 먼저
  }

  destroy() {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    this.joy = { sx: 0, sy: 0 };
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    try {
      if (this.app.renderer) this.app.destroy(true, { children: true });
    } catch {
      /* init 전이면 무시 */
    }
    // 스프라이트는 텍스처를 파괴하지 않으니(공유 텍스처) 주인인 씬이 직접 해제해요.
    for (const a of this.avatars.values()) this.freeAvatarTextures(a);
    this.avatars.clear();
    for (const t of this.shared) t.destroy(true);
    this.shared = [];
    this.furnitureTex.clear();
    this.emoteTex.clear();
  }

  /** 테스트용: 텍스처 수명 상태 */
  textureStats() {
    return {
      avatarSheetsLive: this.sheetsMade - this.sheetsFreed,
      avatarSheetsMade: this.sheetsMade,
      avatarSheetsFreed: this.sheetsFreed,
      emoteKinds: this.emoteTex.size,
      furnitureTextures: this.furnitureTex.size,
    };
  }

  /** 공유 텍스처를 한 번만 만들어 돌려줘요. */
  private furnitureTexture(key: string, canvas: HTMLCanvasElement): Texture {
    let t = this.furnitureTex.get(key);
    if (!t) {
      t = ownTex(canvas);
      this.furnitureTex.set(key, t);
      this.shared.push(t);
    }
    return t;
  }

  /** 이모트 텍스처(박수는 2프레임). 종류마다 한 번만 만들고 모든 아바타가 같이 써요. */
  private emoteTextures(e: Emote): Texture[] {
    let hit = this.emoteTex.get(e);
    if (!hit) {
      hit = (e === "clap" ? clapFrames() : [emoteCanvas(e)]).map((c) => ownTex(c));
      this.emoteTex.set(e, hit);
      this.shared.push(...hit);
    }
    return hit;
  }

  private addFurniture(it: Furniture) {
    const override = FURNITURE_ART[it.kind];
    const corner = toScreen(it.x * TILE, it.y * TILE); // footprint 뒤쪽 꼭짓점
    // 깊이 정렬: footprint 가운데의 (x + y). 사람은 발 위치의 (x + y)라서
    // 가구보다 앞(화면 아래)에 서면 가구를 가리고, 뒤에 서면 가구에 가려져요.
    const depth = depthOf((it.x + it.w / 2) * TILE, (it.y + it.h / 2) * TILE);
    const layers: { sprite: Sprite; z: number }[] = [];
    if (override) {
      const sprite = Sprite.from(override.src);
      sprite.x = corner.x - it.h * TILE;
      sprite.y = corner.y - (override.offsetY ?? 0);
      layers.push({ sprite, z: depth });
    } else {
      const cached = cachedFurnitureArt(it);
      if (!cached) return;
      const { key, art } = cached;
      const place = (c: HTMLCanvasElement, layer: string) => {
        const sp = new Sprite(this.furnitureTexture(`${key}:${layer}`, c));
        sp.scale.set(1 / ART_RES);
        sp.x = corner.x - art.anchorX;
        sp.y = corner.y - art.anchorY;
        return sp;
      };
      // 앉는 자리: 방석은 앉은 사람 뒤, 등받이는 앞
      const seat = it.kind === "chair" || it.kind === "sofa";
      layers.push({ sprite: place(art.canvas, "base"), z: depth + (art.depthBias ?? 0) - (seat ? 1 : 0) });
      if (art.front) layers.push({ sprite: place(art.front, "front"), z: depth + 1 });
    }
    for (const { sprite, z } of layers) {
      sprite.zIndex = z;
      this.world.addChild(sprite);
    }
    if (it.interactive) {
      const sp = layers[0].sprite;
      sp.eventMode = "static";
      sp.cursor = "pointer";
      if (it.interactive === "coffee") this.coffeeSprite = sp;
    }
  }

  /** 테스트용: 타일 가운데(바닥)가 캔버스에서 어디인지 0~1 비율로 */
  tileToCanvas(tx: number, ty: number) {
    return this.floorToCanvas((tx + 0.5) * TILE, (ty + 0.5) * TILE);
  }

  /** 테스트용: 바닥 좌표(px)가 캔버스에서 어디인지 0~1 비율로 */
  floorToCanvas(fx: number, fy: number) {
    const p = toScreen(fx, fy);
    return { x: p.x / VIEW_W, y: p.y / VIEW_H };
  }

  // ---------- 사람 ----------
  setMe(id: string) {
    this.meId = id;
    const me = this.avatars.get(id);
    if (me) {
      me.isMe = true;
      this.lastSent = { x: me.x, y: me.y, dir: me.dir, moving: false, at: 0 };
    }
  }

  upsertUser(u: UserState) {
    const existing = this.avatars.get(u.id);
    if (existing) {
      this.setRemoteTarget(u.id, u.x, u.y, u.dir, u.moving);
      this.setStatus(u.id, u.status);
      this.applyTimer(existing, u.timer);
      this.redrawAvatar(existing, u.avatar);
      return;
    }
    const { sheet, frames } = this.makeFrames(u.avatar);
    const sprite = new Sprite(frames[0][0]);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(CHAR_SCALE);
    const sp = toScreen(u.x, u.y);
    sprite.x = sp.x;
    sprite.y = sp.y + 3;
    const overlay = new Container();
    // 머리 위 이름표 줄: [상태 배지][이름] (반투명 흰 알약 위)
    const nameRow = new Container();
    const nameBg = new Graphics();
    const badge = new Graphics();
    const nameTag = new Text({
      text: u.name,
      style: { fontFamily: FONT, fontSize: 11, fontWeight: "700", fill: 0x2a1f2e },
    });
    nameTag.anchor.set(0, 0.5);
    const timerTag = new Text({ text: "", style: { fontFamily: FONT, fontSize: 11, fontWeight: "800", fill: 0xd94a4a } });
    timerTag.anchor.set(0, 0.5);
    timerTag.visible = false;
    nameRow.addChild(nameBg, badge, nameTag, timerTag);
    overlay.addChild(nameRow);
    this.world.addChild(sprite);
    this.ui.addChild(overlay);
    const a: Avatar = {
      id: u.id,
      isMe: u.id === this.meId,
      x: u.x,
      y: u.y,
      tx: u.x,
      ty: u.y,
      dir: u.dir,
      moving: u.moving,
      status: u.status,
      animT: 0,
      frames,
      sheet,
      avatarKey: JSON.stringify(u.avatar),
      sprite,
      overlay,
      nameTag,
      nameRow,
      nameBg,
      badge,
      timerTag,
      timerSecs: -1,
      badgeStatus: u.status,
      emotes: [],
    };
    this.avatars.set(u.id, a);
    this.applyTimer(a, u.timer);
    if (a.isMe) this.lastSent = { x: a.x, y: a.y, dir: a.dir, moving: false, at: 0 };
  }

  private makeFrames(cfg: AvatarConfig): { sheet: Texture; frames: Texture[][] } {
    const sheet = ownTex(buildAvatarSheet(cfg));
    this.sheetsMade++;
    const frames = DIR_ROWS.map((_, row) =>
      [0, 1, 2].map((f) => new Texture({ source: sheet.source, frame: new Rectangle(f * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H) })),
    );
    return { sheet, frames };
  }

  /** 아바타 시트와 거기서 자른 프레임 텍스처를 모두 해제해요(소스는 시트가 주인). */
  private freeAvatarTextures(a: Avatar) {
    for (const row of a.frames) for (const t of row) t.destroy(false);
    a.sheet.destroy(true);
    this.sheetsFreed++;
  }

  /** 모양(파츠)이 바뀐 사람은 새 시트로 다시 그리고 예전 텍스처를 해제해요. */
  private redrawAvatar(a: Avatar, cfg: AvatarConfig) {
    const key = JSON.stringify(cfg);
    if (key === a.avatarKey) return;
    const old = { sheet: a.sheet, frames: a.frames };
    const next = this.makeFrames(cfg);
    a.frames = next.frames;
    a.sheet = next.sheet;
    a.avatarKey = key;
    a.sprite.texture = next.frames[DIR_ROWS.indexOf(a.dir) >= 0 ? DIR_ROWS.indexOf(a.dir) : 0][0];
    for (const row of old.frames) for (const t of row) t.destroy(false);
    old.sheet.destroy(true);
    this.sheetsFreed++;
  }

  removeUser(id: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.sprite.destroy(); // 텍스처는 따로 해제
    a.overlay.destroy({ children: true });
    this.freeAvatarTextures(a);
    this.avatars.delete(id);
  }

  setRemoteTarget(id: string, x: number, y: number, dir: Dir, moving: boolean) {
    const a = this.avatars.get(id);
    if (!a || a.isMe) return;
    a.tx = x;
    a.ty = y;
    a.dir = dir;
    a.moving = moving;
    if (Math.hypot(a.x - x, a.y - y) > 200) {
      a.x = x;
      a.y = y;
    }
  }

  setStatus(id: string, s: Status) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.status = s;
    this.drawBadge(a);
  }

  /** 뽀모도로 타이머를 바꿔요(남은 시간은 받은 시점 기준, 이 화면 시계로 카운트다운). null이면 끔. */
  setTimer(id: string, t: TimerState | null) {
    const a = this.avatars.get(id);
    if (a) this.applyTimer(a, t ?? undefined);
  }

  private applyTimer(a: Avatar, t: TimerState | undefined) {
    a.timer = t && t.left > 0 ? { phase: t.phase, endsAt: performance.now() + t.left } : undefined;
    a.timerSecs = -2; // 항상 다시 그리게
    this.refreshTimer(a, performance.now());
  }

  /** 초가 바뀔 때만 글자와 이름표를 다시 그려요(매 프레임 그리지 않아요). */
  private refreshTimer(a: Avatar, now: number) {
    let secs = a.timer ? Math.max(0, Math.ceil((a.timer.endsAt - now) / 1000)) : -1;
    if (a.timer && secs <= 0) {
      a.timer = undefined; // 끝났어요
      secs = -1;
    }
    if (secs === a.timerSecs) return;
    a.timerSecs = secs;
    if (a.timer) {
      const mm = String(Math.floor(secs / 60)).padStart(2, "0");
      const ss = String(secs % 60).padStart(2, "0");
      a.timerTag.text = `${a.timer.phase === "focus" ? "집중 중" : "휴식"} ${mm}:${ss}`;
      a.timerTag.style.fill = a.timer.phase === "focus" ? 0xd94a4a : 0x2f9e6a;
      a.timerTag.visible = true;
    } else {
      a.timerTag.text = "";
      a.timerTag.visible = false;
    }
    this.drawBadge(a);
  }

  /** 상태 배지(아이콘)와 이름표 알약을 다시 그려요. 중심(0,0) 기준 가로 가운데 정렬. */
  private drawBadge(a: Avatar) {
    const R = 7;
    const gap = 4;
    const padX = 4;
    const h = 18;
    const timerW = a.timerTag.visible ? 7 + a.timerTag.width : 0;
    const w = padX + R * 2 + gap + a.nameTag.width + timerW + padX + 2;
    const x0 = -w / 2;
    const col = STATUS_COLOR[a.status];
    a.nameBg.clear();
    a.nameBg.roundRect(x0, -h / 2, w, h, h / 2).fill({ color: 0xffffff, alpha: 0.92 }).stroke({ width: 1.5, color: col });
    const cx = x0 + padX + R;
    const g = a.badge;
    g.clear();
    g.circle(cx, 0, R).fill(col);
    if (a.status === "focus") {
      // 집중 중: 과녁
      g.circle(cx, 0, 4.2).stroke({ width: 1.4, color: 0xffffff });
      g.circle(cx, 0, 1.6).fill(0xffffff);
    } else if (a.status === "away") {
      // 자리 비움: 초승달
      g.circle(cx - 0.6, 0.2, 4.2).fill(0xffffff);
      g.circle(cx + 1.4, -1.4, 3.6).fill(col);
    } else {
      // 수다 가능: 말풍선 + 점 세 개
      g.roundRect(cx - 4.5, -3.6, 9, 6.2, 2.4).fill(0xffffff);
      g.poly([cx - 2.6, 2.4, cx - 0.4, 2.4, cx - 3.2, 4.6]).fill(0xffffff);
      for (const dx of [-2.4, 0, 2.4]) g.circle(cx + dx, -0.5, 0.8).fill(col);
    }
    a.nameTag.x = cx + R + gap;
    a.nameTag.y = 0;
    a.timerTag.x = a.nameTag.x + a.nameTag.width + 7;
    a.timerTag.y = 0;
    a.badgeStatus = a.status;
    // 접근성 라벨: 집중 타이머면 "이름 집중 중 mm:ss", 휴식이면 "이름 수다 가능, 휴식 mm:ss"처럼 상태와 남은 시간을 한 번씩만
    const timerText = a.timerTag.visible ? a.timerTag.text : "";
    a.nameRow.label = !timerText ? `${a.nameTag.text} ${STATUS_LABEL[a.status]}` : timerText.startsWith(STATUS_LABEL[a.status]) ? `${a.nameTag.text} ${timerText}` : `${a.nameTag.text} ${STATUS_LABEL[a.status]}, ${timerText}`;
  }

  private measureBubble = canvasMeasure(`400 ${BUBBLE_FONT_SIZE}px ${FONT}`);

  /** 말풍선: 한국어 단어 단위 줄바꿈, 글자에 맞춘 크기. 꼬리 끝이 (0,0)이에요. */
  showBubble(id: string, text: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.bubble?.node.destroy({ children: true });
    const lines = wrapWords(text, BUBBLE_MAX_W, this.measureBubble, BUBBLE_MAX_LINES);
    const node = new Container();
    const label = new Text({
      text: lines.join("\n"),
      style: { fontFamily: FONT, fontSize: BUBBLE_FONT_SIZE, fill: 0x2a1f2e, lineHeight: BUBBLE_LINE_H, wordWrap: false },
    });
    const textW = Math.max(...lines.map((l) => this.measureBubble(l)));
    const w = Math.max(Math.ceil(textW) + BUBBLE_PAD_X * 2, 34);
    const h = lines.length * BUBBLE_LINE_H + BUBBLE_PAD_Y * 2;
    const top = -h - BUBBLE_TAIL;
    const g = new Graphics();
    g.roundRect(-w / 2, top, w, h, Math.min(10, h / 2)).fill(0xffffff).stroke({ width: 2, color: 0x2a1f2e });
    g.poly([-6, -BUBBLE_TAIL - 1, 6, -BUBBLE_TAIL - 1, 0, 0]).fill(0xffffff);
    g.moveTo(-6, -BUBBLE_TAIL).lineTo(0, 0).lineTo(6, -BUBBLE_TAIL).stroke({ width: 2, color: 0x2a1f2e });
    label.x = -w / 2 + BUBBLE_PAD_X;
    label.y = top + BUBBLE_PAD_Y;
    node.addChild(g, label);
    a.overlay.addChild(node);
    a.bubble = { node, until: performance.now() + BUBBLE_MS, h: h + BUBBLE_TAIL, lines };
  }

  showEmote(id: string, e: Emote) {
    const a = this.avatars.get(id);
    if (!a) return;
    if (e === "clap") {
      // 박수: 손 벌림 ↔ 짝(충격선) 프레임을 번갈아 보여 줘요
      const frames = this.emoteTextures("clap");
      const s = new Sprite(frames[0]);
      s.anchor.set(0.5, 1);
      s.scale.set(CLAP_SCALE);
      a.overlay.addChild(s);
      a.emotes.push({ node: s, t: 0, frames });
    } else {
      const s = new Sprite(this.emoteTextures(e)[0]);
      s.anchor.set(0.5, 1);
      s.scale.set(1.6);
      a.overlay.addChild(s);
      a.emotes.push({ node: s, t: 0 });
    }
    if (e === "coffee") this.puffSteam();
  }

  private puffSteam() {
    const top = toScreen((this.coffee.x + 0.5) * TILE, (this.coffee.y + 0.45) * TILE, 90);
    const cx = top.x;
    const cy = top.y;
    for (let i = 0; i < 3; i++) {
      const g = new Graphics().circle(0, 0, 4 + i).fill({ color: 0xffffff, alpha: 0.9 });
      g.x = cx - 6 + i * 6;
      g.y = cy;
      this.ui.addChild(g);
      this.steam.push({ node: g, t: -i * 0.2 });
    }
  }

  getPosition(id: string) {
    const a = this.avatars.get(id);
    return a ? { x: a.x, y: a.y, dir: a.dir, moving: a.moving } : null;
  }

  /** 테스트/접근성용: 특정 타일로 걸어가기 */
  walkToTile(tx: number, ty: number): boolean {
    const me = this.me();
    if (!me) return false;
    const p = planPath(me.x, me.y, tx, ty);
    if (!p) return false;
    this.path = p;
    return true;
  }

  /** 테스트용: 지금 걸어갈 경유점(px) */
  getPath(): [number, number][] {
    return this.path.map(([x, y]) => [x, y]);
  }

  /** 서버가 이동을 거절했을 때 서버가 아는 위치로 되돌려요. */
  /** 테스트용: 서버 보정 받은 횟수 */
  corrections = 0;
  correctMe(x: number, y: number) {
    const me = this.me();
    if (!me) return;
    this.corrections++;
    me.x = x;
    me.y = y;
    this.path = [];
    this.lastSent = { x: Math.round(x), y: Math.round(y), dir: me.dir, moving: me.moving, at: performance.now() };
  }

  // ---------- 입력 ----------
  private onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    // Ctrl/Cmd/Alt 조합은 브라우저·OS 단축키(새로고침, 뒤로 가기 등)예요. 가로채지도, 움직이지도 않아요.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) {
      e.preventDefault();
      this.keys.add(k);
      this.path = [];
    }
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onBlur = () => this.keys.clear();

  private me() {
    return this.meId ? this.avatars.get(this.meId) : undefined;
  }

  private onPointer(e: FederatedPointerEvent) {
    const me = this.me();
    if (!me) return;
    const pos = e.getLocalPosition(this.app.stage);
    const c = this.coffee;
    // 커피머신 클릭(카운터 위에 올라간 머신 그림 영역)
    const cs = this.coffeeSprite;
    if (cs && pos.x >= cs.x && pos.x < cs.x + cs.width && pos.y >= cs.y && pos.y < cs.y + cs.height) {
      const near = Math.hypot(me.x - (c.x * TILE + TILE / 2), me.y - (c.y * TILE + TILE / 2)) < TILE * 2.6;
      if (near) {
        me.dir = "up";
        this.cb.onInteract("coffee");
      } else this.walkToTile(c.x, c.y + 1);
      return;
    }
    // 화면 → 바닥 좌표로 되돌려서 클릭한 마름모 타일을 찾아요
    const fl = toFloor(pos.x, pos.y);
    const tx = Math.floor(fl.x / TILE);
    const ty = Math.floor(fl.y / TILE);
    if (tileBlocked(tx, ty)) return;
    this.walkToTile(tx, ty);
  }

  // ---------- 매 프레임 ----------
  private tick(dt: number) {
    if (dt > 0.1) dt = 0.1;
    const now = performance.now();
    const me = this.me();
    if (me) this.stepMe(me, dt, now);

    for (const a of this.avatars.values()) {
      if (!a.isMe) {
        // 다른 사람: 목표 위치로 부드럽게 보간
        const k = 1 - Math.exp(-dt * 12);
        a.x += (a.tx - a.x) * k;
        a.y += (a.ty - a.y) * k;
        if (Math.hypot(a.tx - a.x, a.ty - a.y) < 0.5) {
          a.x = a.tx;
          a.y = a.ty;
        }
      }
      const walking = a.isMe ? a.moving : a.moving || Math.hypot(a.tx - a.x, a.ty - a.y) > 1.5;
      a.animT = walking ? a.animT + dt : 0;
      const frame = walking ? WALK_CYCLE[Math.floor(a.animT * 8) % WALK_CYCLE.length] : 0;
      const row = DIR_ROWS.indexOf(a.dir);
      a.sprite.texture = a.frames[row][frame];
      const sitting = !walking && !!seatAt(a.x, a.y);
      const sp = toScreen(a.x, a.y, sitting ? SIT_LIFT : 0);
      a.sprite.x = Math.round(sp.x);
      a.sprite.y = Math.round(sp.y) + 3;
      a.sprite.zIndex = depthOf(a.x, a.y);
      a.overlay.x = Math.round(sp.x);
      a.overlay.y = Math.round(sp.y);

      if (a.timer || a.timerSecs >= 0) this.refreshTimer(a, now);

      // 머리 위 세로 배치: 머리 → 이름표(상태 배지) → 말풍선 → 이모트 (겹치지 않게 아래부터 쌓아요)
      let y = -FRAME_H * CHAR_SCALE + 2;
      a.nameRow.y = y - 10;
      y -= 21;
      if (a.bubble) {
        if (now > a.bubble.until) {
          a.bubble.node.destroy({ children: true });
          a.bubble = undefined;
        } else {
          a.bubble.node.y = y;
          y -= a.bubble.h + 2;
        }
      }
      const emoteBase = y;
      a.emotes = a.emotes.filter((em) => {
        em.t += dt;
        if (em.frames) em.node.texture = em.frames[Math.floor(em.t / CLAP_FRAME_SEC) % em.frames.length];
        em.node.y = emoteBase - 2 - em.t * 22;
        em.node.x = Math.sin(em.t * 6) * 3;
        em.node.alpha = Math.max(0, 1 - Math.max(0, em.t - 1.1) / 0.5);
        if (em.t > 1.6) {
          em.node.destroy();
          return false;
        }
        return true;
      });
    }
    this.steam = this.steam.filter((s) => {
      s.t += dt;
      if (s.t < 0) {
        s.node.visible = false;
        return true;
      }
      s.node.visible = true;
      s.node.y -= dt * 20;
      s.node.alpha = Math.max(0, 1 - s.t / 1.2);
      if (s.t > 1.2) {
        s.node.destroy();
        return false;
      }
      return true;
    });
  }

  private stepMe(me: Avatar, dt: number, now: number) {
    let vx = 0;
    let vy = 0;
    const k = this.keys;
    // 키는 화면 방향 그대로: →는 화면 오른쪽, ↑는 화면 위쪽으로 가요.
    // 화면 방향(sx, sy)을 바닥 좌표로 바꾸면 → = (+1, -1), ↑ = (-1, -1) 이에요.
    let sx = 0;
    let sy = 0;
    if (k.has("arrowleft") || k.has("a")) sx -= 1;
    if (k.has("arrowright") || k.has("d")) sx += 1;
    if (k.has("arrowup") || k.has("w")) sy -= 1;
    if (k.has("arrowdown") || k.has("s")) sy += 1;
    if (sx === 0 && sy === 0) {
      sx = this.joy.sx;
      sy = this.joy.sy;
    }
    vx = sx + sy;
    vy = sy - sx;

    if (vx === 0 && vy === 0 && this.path.length) {
      const [gx, gy] = this.path[0];
      const dx = gx - me.x;
      const dy = gy - me.y;
      const d = Math.hypot(dx, dy);
      if (d < SPEED * dt + 0.5) {
        me.x = gx;
        me.y = gy;
        this.path.shift();
      } else {
        vx = dx / d;
        vy = dy / d;
      }
    }

    const moving = vx !== 0 || vy !== 0;
    if (moving) {
      const len = Math.hypot(vx, vy);
      const sx = (vx / len) * SPEED * dt;
      const sy = (vy / len) * SPEED * dt;
      // 프레임이 밀려 한 걸음이 커져도 서버가 받아 주는 한 메시지 이동 거리(MOVE_MAX_STEP_PX)를 넘지 않게,
      // 이번 걸음이 마지막 전송 위치에서 그 한도에 닿으면 먼저 지금 위치를 보내요.
      // 보낼 수 있는 간격이 안 됐으면 이번 프레임은 쉬어요(서버가 거절하고 되돌리는 것보다 낫죠).
      const L0 = this.lastSent;
      if (Math.hypot(Math.round(me.x + sx) - L0.x, Math.round(me.y + sy) - L0.y) > MOVE_MAX_STEP_PX - STEP_MARGIN_PX) {
        if (now - L0.at >= SEND_INTERVAL) this.sendMove(me, now);
        if (Math.hypot(Math.round(me.x + sx) - this.lastSent.x, Math.round(me.y + sy) - this.lastSent.y) > MOVE_MAX_STEP_PX - STEP_MARGIN_PX) {
          me.moving = true;
          return;
        }
      }
      // 클라이언트 예측 이동 + 축별 충돌
      if (walkable(me.x + sx, me.y)) me.x += sx;
      if (walkable(me.x, me.y + sy)) me.y += sy;
      me.dir = isoDir(vx, vy, me.dir);
    }
    me.moving = moving;

    // 자리 앉기 → 상태 자동 변경 (멈췄을 때 의자/소파 타일 위면 앉은 걸로 봐요)
    if (!moving) {
      const seat = seatAt(me.x, me.y);
      const seatKey = seat ? `${Math.floor(me.x / TILE)},${Math.floor(me.y / TILE)}` : "";
      if (seat && seatKey !== this.lastSeatKey) {
        me.dir = "up";
        this.cb.onSeat(seat);
      }
      this.lastSeatKey = seatKey;
    }

    // 위치 전송(초당 최대 10회, 멈췄을 때도 한 번)
    const L = this.lastSent;
    const changed = Math.round(me.x) !== L.x || Math.round(me.y) !== L.y || me.dir !== L.dir || me.moving !== L.moving;
    // 서버는 한 메시지에 MOVE_MAX_STEP_PX 넘게 움직이면 거절해요. 프레임이 밀려 전송이 늦어졌으면
    // 간격을 기다리지 않고 바로 보내서 한 번에 보내는 거리가 커지지 않게 해요.
    const farFromSent = Math.hypot(Math.round(me.x) - L.x, Math.round(me.y) - L.y) >= MOVE_MAX_STEP_PX / 2;
    if (changed && (now - L.at >= SEND_INTERVAL || (farFromSent && now - L.at >= MOVE_MIN_INTERVAL_MS))) this.sendMove(me, now);
  }

  private sendMove(me: Avatar, now: number) {
    this.lastSent = { x: Math.round(me.x), y: Math.round(me.y), dir: me.dir, moving: me.moving, at: now };
    this.cb.onMove(this.lastSent.x, this.lastSent.y, me.dir, me.moving);
  }
}

/**
 * 바닥 이동 방향(vx, vy) → 미니미 아이소 방향.
 * right=SE(+x), down=SW(+y), up=NE(-y), left=NW(-x). 화면에서 수평/수직으로만 움직이면
 * 직전 방향을 참고해 앞/뒤 또는 좌/우를 유지해요.
 */
export function isoDir(vx: number, vy: number, prev: Dir): Dir {
  // 화면에서 본 이동 벡터와 네 아이소 방향(화면 기울기 2:1) 중 각도가 가장 가까운 것.
  const sx = vx - vy;
  const sy = (vx + vy) / 2;
  const len = Math.hypot(sx, sy);
  if (len < 1e-9) return prev;
  let best: Dir = prev;
  let bestDot = -Infinity;
  for (const [d, [dx, dy]] of ISO_DIR_VEC) {
    const dot = (sx * dx + sy * dy) / len;
    // 거의 같은 거리면(화면 수평/수직 이동) 직전 방향을 유지해 깜빡이지 않게
    if (dot > bestDot + 1e-6 || (Math.abs(dot - bestDot) <= 1e-6 && d === prev)) {
      best = d;
      bestDot = dot;
    }
  }
  return best;
}

const N = Math.hypot(1, 0.5);
const ISO_DIR_VEC: [Dir, [number, number]][] = [
  ["right", [1 / N, 0.5 / N]], // SE
  ["down", [-1 / N, 0.5 / N]], // SW
  ["up", [1 / N, -0.5 / N]], // NE
  ["left", [-1 / N, -0.5 / N]], // NW
];
