// PixiJS로 오피스 맵과 미니미를 그리고, 내 이동(키보드/클릭)과 다른 사람 보간을 처리해요.
import { Application, Container, Graphics, Rectangle, Sprite, Text, Texture, type FederatedPointerEvent } from "pixi.js";
import type { AvatarConfig } from "../shared/avatar";
import { FURNITURE, TILE, WORLD_H, WORLD_W, findPath, seatAt, tileBlocked, walkable, type Furniture } from "../shared/map";
import type { Dir, Emote, Status, UserState } from "../shared/protocol";
import { DIR_ROWS, FRAME_H, FRAME_W, WALK_CYCLE, buildAvatarSheet } from "../avatar/draw";
import { FURNITURE_ART } from "../assets/manifest";
import { drawBackground, drawFurniture } from "./art";
import { emoteCanvas } from "./emotes";

const SPEED = 120; // px/s
const CHAR_SCALE = 1.5;
const SEND_INTERVAL = 100; // 초당 10회
const BUBBLE_MS = 5000;
const FONT = '"Gothic A1", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const STATUS_COLOR: Record<Status, number> = { focus: 0xff6b6b, away: 0x9aa3b2, chat: 0x3ccf7a };

function nearestTex(canvas: HTMLCanvasElement): Texture {
  const t = Texture.from(canvas);
  t.source.scaleMode = "nearest";
  return t;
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
  frames: Texture[][]; // [dirRow][frame]
  sprite: Sprite;
  overlay: Container;
  nameTag: Text;
  dot: Graphics;
  bubble?: { node: Container; until: number };
  emotes: { node: Sprite; t: number }[];
}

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
  private path: [number, number][] = [];
  private lastSent = { x: -1, y: -1, dir: "down" as Dir, moving: false, at: 0 };
  private lastSeatKey = "";
  private steam: { node: Graphics; t: number }[] = [];
  private destroyed = false;
  private coffee = FURNITURE.find((f) => f.interactive === "coffee")!;
  private cb: SceneCallbacks;

  constructor(cb: SceneCallbacks) {
    this.cb = cb;
  }

  async init(host: HTMLElement) {
    await this.app.init({
      width: WORLD_W,
      height: WORLD_H,
      background: "#fbd5df",
      antialias: false,
      // CSS로 늘려 보여서 글자가 뭉개지지 않게 최소 2배로 그려요.
      resolution: Math.max(2, Math.min(window.devicePixelRatio || 1, 3)),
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

    this.app.stage.addChild(new Sprite(nearestTex(drawBackground())));
    this.world.sortableChildren = true;
    this.app.stage.addChild(this.world, this.ui);

    for (const it of FURNITURE) this.addFurniture(it);

    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = new Rectangle(0, 0, WORLD_W, WORLD_H);
    this.app.stage.on("pointerdown", (e) => this.onPointer(e));
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.app.ticker.add((t) => this.tick(t.deltaMS / 1000));
  }

  destroy() {
    this.destroyed = true;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    try {
      if (this.app.renderer) this.app.destroy(true, { children: true });
    } catch {
      /* init 전이면 무시 */
    }
  }

  private addFurniture(it: Furniture) {
    const override = FURNITURE_ART[it.kind];
    let sprite: Sprite;
    let offsetY = 0;
    if (override) {
      sprite = Sprite.from(override.src);
      offsetY = override.offsetY ?? 0;
    } else {
      const art = drawFurniture(it);
      if (!art) return;
      sprite = new Sprite(nearestTex(art.canvas));
      offsetY = art.offsetY;
    }
    sprite.x = it.x * TILE;
    sprite.y = it.y * TILE - offsetY;
    // 깊이 정렬: 의자/소파는 항상 사람 아래, 나머지는 바닥 끝 기준
    sprite.zIndex = it.kind === "chair" || it.kind === "sofa" ? it.y * TILE : it.kind === "window" || it.kind === "whiteboard" ? 0 : (it.y + it.h) * TILE - 1;
    if (it.interactive) {
      sprite.eventMode = "static";
      sprite.cursor = "pointer";
    }
    this.world.addChild(sprite);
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
      return;
    }
    const frames = this.makeFrames(u.avatar);
    const sprite = new Sprite(frames[0][0]);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(CHAR_SCALE);
    sprite.x = u.x;
    sprite.y = u.y + 4;
    const overlay = new Container();
    const nameTag = new Text({
      text: u.name,
      style: { fontFamily: FONT, fontSize: 12, fontWeight: "700", fill: 0x2a1f2e, stroke: { color: 0xffffff, width: 3 } },
    });
    nameTag.anchor.set(0.5, 0);
    nameTag.y = 6;
    const dot = new Graphics();
    overlay.addChild(nameTag, dot);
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
      sprite,
      overlay,
      nameTag,
      dot,
      emotes: [],
    };
    this.avatars.set(u.id, a);
    this.drawDot(a);
    if (a.isMe) this.lastSent = { x: a.x, y: a.y, dir: a.dir, moving: false, at: 0 };
  }

  private makeFrames(cfg: AvatarConfig): Texture[][] {
    const base = nearestTex(buildAvatarSheet(cfg));
    return DIR_ROWS.map((_, row) =>
      [0, 1, 2].map((f) => new Texture({ source: base.source, frame: new Rectangle(f * FRAME_W, row * FRAME_H, FRAME_W, FRAME_H) })),
    );
  }

  removeUser(id: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.sprite.destroy();
    a.overlay.destroy({ children: true });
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
    this.drawDot(a);
  }

  private drawDot(a: Avatar) {
    const w = a.nameTag.width;
    a.dot.clear();
    a.dot.circle(-w / 2 - 7, 14, 4).fill(STATUS_COLOR[a.status]).stroke({ width: 1.5, color: 0xffffff });
  }

  showBubble(id: string, text: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.bubble?.node.destroy({ children: true });
    const node = new Container();
    const label = new Text({
      text,
      style: { fontFamily: FONT, fontSize: 12, fill: 0x2a1f2e, wordWrap: true, wordWrapWidth: 150, breakWords: true, lineHeight: 16 },
    });
    const pad = 7;
    const w = Math.max(label.width + pad * 2, 30);
    const h = label.height + pad * 2;
    const g = new Graphics();
    g.roundRect(-w / 2, -h - 8, w, h, 8).fill(0xffffff).stroke({ width: 2, color: 0x2a1f2e });
    g.poly([-6, -10, 6, -10, 0, -2]).fill(0xffffff);
    g.moveTo(-6, -9).lineTo(0, -2).lineTo(6, -9).stroke({ width: 2, color: 0x2a1f2e });
    label.x = -w / 2 + pad;
    label.y = -h - 8 + pad;
    node.addChild(g, label);
    a.overlay.addChild(node);
    a.bubble = { node, until: performance.now() + BUBBLE_MS };
  }

  showEmote(id: string, e: Emote) {
    const a = this.avatars.get(id);
    if (!a) return;
    const s = new Sprite(nearestTex(emoteCanvas(e)));
    s.anchor.set(0.5, 1);
    s.scale.set(1.6);
    a.overlay.addChild(s);
    a.emotes.push({ node: s, t: 0 });
    if (e === "coffee") this.puffSteam();
  }

  private puffSteam() {
    const cx = this.coffee.x * TILE + TILE / 2;
    const cy = this.coffee.y * TILE - 30;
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
    const p = findPath(Math.floor(me.x / TILE), Math.floor(me.y / TILE), tx, ty);
    if (!p) return false;
    this.path = p.slice(1);
    return true;
  }

  // ---------- 입력 ----------
  private onKeyDown = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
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
    // 커피머신 클릭(머신 그림이 위로 튀어나와 있어서 위쪽 여유를 줘요)
    if (pos.x >= c.x * TILE && pos.x < (c.x + 1) * TILE && pos.y >= c.y * TILE - 34 && pos.y < (c.y + 1) * TILE) {
      const near = Math.hypot(me.x - (c.x * TILE + TILE / 2), me.y - (c.y * TILE + TILE / 2)) < TILE * 2.6;
      if (near) {
        me.dir = "up";
        this.cb.onInteract("coffee");
      } else this.walkToTile(c.x, c.y + 1);
      return;
    }
    const tx = Math.floor(pos.x / TILE);
    const ty = Math.floor(pos.y / TILE);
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
      a.sprite.x = Math.round(a.x);
      a.sprite.y = Math.round(a.y) + 4;
      a.sprite.zIndex = a.y;
      a.overlay.x = Math.round(a.x);
      a.overlay.y = Math.round(a.y);

      const head = -FRAME_H * CHAR_SCALE;
      if (a.bubble) {
        if (now > a.bubble.until) {
          a.bubble.node.destroy({ children: true });
          a.bubble = undefined;
        } else a.bubble.node.y = head;
      }
      a.emotes = a.emotes.filter((em) => {
        em.t += dt;
        em.node.y = head - 4 - em.t * 26 - (a.bubble ? a.bubble.node.height : 0);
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
    if (k.has("arrowleft") || k.has("a")) vx -= 1;
    if (k.has("arrowright") || k.has("d")) vx += 1;
    if (k.has("arrowup") || k.has("w")) vy -= 1;
    if (k.has("arrowdown") || k.has("s")) vy += 1;

    if (vx === 0 && vy === 0 && this.path.length) {
      const [tx, ty] = this.path[0];
      const gx = tx * TILE + TILE / 2;
      const gy = ty * TILE + TILE / 2;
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
      // 클라이언트 예측 이동 + 축별 충돌
      if (walkable(me.x + sx, me.y)) me.x += sx;
      if (walkable(me.x, me.y + sy)) me.y += sy;
      if (Math.abs(vx) > Math.abs(vy)) me.dir = vx < 0 ? "left" : "right";
      else me.dir = vy < 0 ? "up" : "down";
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
    if (changed && now - L.at >= SEND_INTERVAL) {
      this.lastSent = { x: Math.round(me.x), y: Math.round(me.y), dir: me.dir, moving: me.moving, at: now };
      this.cb.onMove(this.lastSent.x, this.lastSent.y, me.dir, me.moving);
    }
  }
}
