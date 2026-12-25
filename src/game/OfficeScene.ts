// PixiJS로 아이소메트릭 오피스 맵과 미니미를 그리고, 내 이동(키보드/클릭)과 다른 사람 보간을 처리해요.
// 위치·충돌·길찾기·서버 검증은 모두 바닥 좌표(타일 x 32px)로 하고, 그릴 때만 iso.ts로 화면에 투영해요.
import { Application, CanvasSource, Container, Graphics, Rectangle, Sprite, Text, Texture, type FederatedPointerEvent } from "pixi.js";
import type { AvatarConfig } from "../shared/avatar";
import { FACING_DELTA, OPPOSITE, TILE, applyFurnitureEdit, editTarget, getMap, interiorFoodTruck, nearStation, planPath, portalAt, seatAt, seatFacingAt, setMapFurniture, tileBlocked, walkable, type Facing, type Furniture, type MapId, type StationId } from "../shared/map";
// portalAt: stepMe에서 포탈 자동 워프에 써요
import { MOVE_MAX_STEP_PX, MOVE_MIN_INTERVAL_MS, MOVE_SPEED, STATUS_LABEL, type Dir, type Emote, type HeldItem, type RideId, type Status, type SwearMark, type TimerState, type UserState } from "../shared/protocol";
import { MAX_SPEED_MULT, RIDES, rideAnimFrame } from "../shared/rides";
import { RIDE_COLS, RIDE_GROUND, RIDE_H, RIDE_ROWS, RIDE_W, buildRideSheet } from "./rideArt";
import { DIR_ROWS, FRAME_H, FRAME_W, SIT_FRAME, WALK_CYCLE, buildAvatarSheet } from "../avatar/draw";
import { FRAME_H_HQ, FRAME_W_HQ, buildAvatarSheetHq } from "../avatar/drawHq";
import { FURNITURE_ART } from "../assets/manifest";
import { ART_RES, cachedFurnitureArt, drawBackground, invalidateFurnitureCache, trimFurnitureCache } from "./art";
import { dotCanvas, drawLighting, monitorGlowCanvas, monitorSpots, shadowCanvas, shaftGeometry } from "./artfx";
import { QUALITY_CONFIG, type Quality, type QualityConfig } from "./quality";
import { buildHighFx, createHighFxState, teardownHighFx, updateHighFx, type HighFxState } from "./highfx";
import { 
  preloadPhotorealTextures, 
  unloadPhotorealTextures,
  preloadFurnitureSprites,
  unloadFurnitureSprites,
  areTexturesLoaded, 
  areTexturesLoading,
  areFurnitureLoaded,
  areFurnitureLoading,
} from "./photoreal";
import { VIEW_H, VIEW_W, depthOf, toFloor, toScreen } from "./iso";
import { ANGER_SCALE, CLAP_FRAME_SEC, CLAP_SCALE, SWEAR_SCALE, clapFrames, emoteCanvas, swearFrames } from "./emotes";
import { canvasMeasure, wrapWords } from "./textwrap";
import { avatars as testAvatars, loadReferenceArt, loadTestAvatar, specs as testSpecs, scale as testScale } from "./testArt/referenceArt";
import { testCharacterOf } from "./testArt/characters";

const isTestArt = typeof location !== "undefined" && location.pathname.startsWith("/test");

const SPEED = MOVE_SPEED; // 바닥 px/s (서버 과속 검증과 같은 값)
const CHAR_SCALE = 1.5;
const SEND_INTERVAL = 100; // 초당 10회
const STEP_MARGIN_PX = 3; // 서버 한도(MOVE_MAX_STEP_PX)에서 반올림·여유로 남겨 두는 거리
const BUBBLE_MS = 5000;
const FONT = '"Gothic A1", "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
const FACING_DIR: Record<Facing, "up" | "down" | "left" | "right"> = { N: "up", S: "down", W: "left", E: "right" };
// 지도 가로세로 비율을 CSS 에서 쓰도록 노출해요(방 크기가 바뀌어도 CSS 상수를 고치지 않게)
if (typeof document !== "undefined") {
  document.documentElement.style.setProperty("--map-w", String(VIEW_W));
  document.documentElement.style.setProperty("--map-h", String(VIEW_H));
}
const SIT_LIFT = 9; // 앉으면 방석 높이만큼 올려 그려요
/** 이름표 옆 상태 글자 색(흰 알약 위에서 읽히게 조금 진하게) */
const STATUS_TEXT_COLOR: Record<Status, number> = { focus: 0xd94a4a, away: 0x6b7280, chat: 0x1f9d5a };
const STATUS_COLOR: Record<Status, number> = { focus: STATUS_TEXT_COLOR.focus, away: 0x9aa3b2, chat: 0x3ccf7a };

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
  /** 이름 옆 배지 글자: 뽀모도로가 돌면 남은 시간("집중 중 mm:ss"/"휴식 mm:ss"), 아니면 상태 글자("집중 중"/"자리 비움"/"대화 가능") */
  timerTag: Text;
  /** 뽀모도로: 이 화면 시계(performance.now) 기준 종료 시각. 서버에서 받은 "남은 시간"으로 계산해요. */
  timer?: { phase: "focus" | "break"; endsAt: number };
  timerSecs: number;
  /** 테스트용: 지금 배지가 보여 주는 글자(타이머가 돌면 타이머 글자) */
  badgeText: string;
  /** 테스트용: 지금 배지가 보여 주는 상태 */
  badgeStatus: Status;
  bubble?: { node: Container; until: number; h: number; lines: string[] };
  emotes: { node: Sprite; t: number; frames?: Texture[] }[]; // frames는 씬이 공유하는 텍스처라 스프라이트가 destroy하지 않아요
  /** 중·상: 발밑 그림자(공유 텍스처, 스프라이트만 아바타 소유) */
  shadow?: Sprite;
  /** 숨쉬기 위상(사람마다 달라서 동시에 숨 쉬지 않아요) */
  phase: number;
  /** 손에 든 물건 */
  held: HeldItem;
  /** 손에 든 컵 스프라이트(아바타 스프라이트 자식) */
  heldNode?: Container;
  /** 지금 있는 맵 */
  mapId: MapId;
  /** 타고 있는 탈것. 캐릭터 그림은 그대로 두고, 발 옆 스프라이트만 바꿔요. */
  ride: RideId | null;
  rideBack?: Sprite;
  rideFront?: Sprite;
}

function phaseOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 628) / 100;
}

const BUBBLE_FONT_SIZE = 12;
const BUBBLE_LINE_H = 17;
const BUBBLE_MAX_W = 168; // 글자 영역 최대 폭
const BUBBLE_MAX_LINES = 6;
const BUBBLE_PAD_X = 9;
const BUBBLE_PAD_Y = 6;
const BUBBLE_TAIL = 7;

/** 멀리서 누른 물건. 그 근처까지 걸어가 멈추면 사용이 확정돼요. */
type PendingUse = {
  mapId: MapId;
  cx: number;
  cy: number;
  reach: number;
  face?: Dir;
  kind: "coffee" | "shop" | "food" | "warp";
  food?: "icecream" | "hotdog";
  warpTo?: MapId;
};

export interface SceneCallbacks {
  onMove(x: number, y: number, dir: Dir, moving: boolean): void;
  onSeat(kind: "focus" | "chat"): void;
  onLeaveSeat?(kind: "focus" | "chat"): void;
  onInteract(kind: "coffee" | "food" | "shop", detail?: "icecream" | "hotdog"): void;
  onWarp(mapId: MapId): void;
  /** 편집 모드에서 가구를 골랐을 때(null = 선택 해제). 배치가 바뀌면 바뀐 모습으로 다시 불러요. */
  onEditSelect?(it: Furniture | null): void;
  /** 편집 모드에서 끌어 놓은 자리. 서버가 검사한 뒤에 배치가 다시 와요. */
  onEditMove?(id: string, x: number, y: number): void;
  /** 다른 캐릭터를 눌렀을 때. 화면 좌표에 메뉴를 띄워요. */
  onPerson?(id: string, name: string, x: number, y: number): void;
  /** 따라가기가 켜지거나 꺼질 때. */
  onFollow?(id: string | null): void;
  onNotice?(message: string): void;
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
  private lastSeatKind: "focus" | "chat" | null = null;
  private steam: { node: Graphics; t: number }[] = [];
  private destroyed = false;
  private mapId: MapId = "office";
  private coffee: Furniture | null = null;
  private coffeeSprite: Sprite | null = null;
  private portalSprites: { sprite: Sprite; to: MapId }[] = [];
  private foodSprites: { sprite: Sprite; food: "icecream" | "hotdog"; it: Furniture }[] = [];
  private shopSprites: { sprite: Sprite; it: Furniture }[] = [];
  private lastPortalKey = "";
  /** 클릭·터치로 걸어가는 중인 물건. 키보드·조이스틱으로 벗어나면 취소돼요. */
  private pendingUse: PendingUse | null = null;
  /** 따라가는 상대. 두 칸 뒤를 유지하고, 앉으면 옆 빈자리에 앉아요. */
  private followId: string | null = null;
  private followTrail: { x: number; y: number }[] = [];
  private followGoal: { x: number; y: number } | null = null;
  private followBlocked: { x: number; y: number } | null = null;
  private followSeatKey = "";
  /** 이동 속도 배율(신발·탈것·커피). 기본 1 */
  private speedMult = 1;
  /** 탈것 시트. 사람마다 만들지 않고 종류마다 한 장이에요. */
  private rideTex = new Map<RideId, { sheet: Texture; frames: Texture[][] }>();
  private cb: SceneCallbacks;
  /** 씬이 주인인 공유 텍스처(이모트). 씬이 destroy될 때 한 번에 정리해요. */
  private shared: Texture[] = [];

  // ----- 그래픽 품질(하/중/상): 배경·가구·조명·그림자 텍스처는 '아트 텍스처'로 따로 관리하고, 품질을 바꾸면 전부 해제 후 다시 만들어요.
  private quality: Quality;
  /** 품질 전환마다 올라가요. 늦은 비동기 로드 콜백이 옛 세대를 덮어쓰지 못하게. */
  private artEpoch = 0;
  private qcfg: QualityConfig;
  private ready = false;
  private host: HTMLElement | null = null;
  private bgSprite: Sprite | null = null;
  private shadowLayer = new Container();
  private lightLayer = new Container();
  private artTex: Texture[] = [];
  private artMade = 0;
  private artFreed = 0;
  private furnitureSprites: Sprite[] = [];
  /** 가구 스프라이트 → 가구(편집 모드에서 누른 가구 찾기). canvas 가 있으면 투명한 곳은 건너뛰어요. */
  private spriteOwner = new Map<Sprite, { it: Furniture; canvas?: HTMLCanvasElement }>();
  // ----- 편집 모드 -----
  private editMode = false;
  private selectedId: string | null = null;
  /** 끌어 옮기는 중. bases 는 놓기 전 스프라이트 위치예요. */
  private drag: {
    pointerId: number;
    id: string;
    ox: number;
    oy: number;
    grabTx: number;
    grabTy: number;
    px: number;
    py: number;
    moved: boolean;
    bases: Map<Sprite, { x: number; y: number; z: number }>;
  } | null = null;
  /** 손을 뗀 뒤 서버 응답 전까지 미리 옮겨 둔 그림. */
  private pendingPreview: OfficeScene["drag"] = null;
  private selGfx: Graphics | null = null;
  private shadowTex: Texture | null = null;
  private shaftsSprite: Sprite | null = null;
  private glowSprite: Sprite | null = null;
  private monitorGlows: { sprite: Sprite; phase: number }[] = [];
  private dust: { sprite: Sprite; win: number; t: number; s: number; z: number; vt: number; vs: number; phase: number }[] = [];
  private plants: { sprite: Sprite; phase: number }[] = [];
  private clock = 0;
  private motionQuery: MediaQueryList | null = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  /** 상 품질 전용 고급 효과 상태 (lazy 로드) */
  private highFx: HighFxState | null = null;
  private furnitureTex = new Map<string, Texture>();
  private emoteTex = new Map<Emote, Texture[]>();
  private swearTex: Texture[] | null = null;
  /** 테스트용: 만들어진/해제된 아바타 시트 수 */
  private sheetsMade = 0;
  private sheetsFreed = 0;

  constructor(cb: SceneCallbacks, quality: Quality = "low") {
    this.cb = cb;
    this.quality = quality;
    this.qcfg = QUALITY_CONFIG[quality];
  }

  /** 움직임 줄이기 설정이면 숨쉬기·흔들림·먼지 같은 움직임은 멈춰요(정적인 조명과 질감은 그대로). */
  private motionOk() {
    return !this.motionQuery?.matches;
  }

  async init(host: HTMLElement) {
    if (isTestArt) await loadReferenceArt();
    await this.app.init({
      width: VIEW_W,
      height: VIEW_H,
      background: "#f6f4ef",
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
    this.host = host;
    // 화면 회전·창 크기 변경으로 맵이 보이는 크기가 크게 바뀌면 그릴 해상도도 맞춰요(CSS 크기는 그대로 100%).
    this.resizeObs = new ResizeObserver(() => {
      const r = this.targetResolution(host);
      if (this.destroyed || !this.app.renderer || Math.abs(r - this.app.renderer.resolution) / this.app.renderer.resolution < 0.2) return;
      this.app.renderer.resize(VIEW_W, VIEW_H, r);
    });
    this.resizeObs.observe(host);

    const bg = new Sprite(Texture.EMPTY);
    bg.scale.set(1 / ART_RES);
    this.bgSprite = bg;
    this.app.stage.addChild(bg);
    this.world.sortableChildren = true;
    this.app.stage.addChild(this.shadowLayer, this.world, this.lightLayer, this.ui);
    this.selGfx = new Graphics();
    this.selGfx.zIndex = 1e9;
    this.selGfx.eventMode = "none";
    this.world.addChild(this.selGfx);
    this.buildArt();
    this.ready = true;

    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = new Rectangle(0, 0, VIEW_W, VIEW_H);
    this.app.stage.on("pointerdown", (e) => this.onStageDown(e));
    this.app.stage.on("globalpointermove", (e) => this.onStageMove(e));
    this.app.stage.on("pointerup", (e) => this.onStageUp(e));
    this.app.stage.on("pointerupoutside", (e) => this.onStageUp(e));
    this.app.stage.on("pointercancel", (e) => this.onStageUp(e, true));
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.app.ticker.add((t) => this.tick(t.deltaMS / 1000));
  }

  /** 보이는 맵 폭 x 기기 배율만큼만 그려요(1~2배). */
  private targetResolution(host: HTMLElement) {
    const cap = Math.min(2, this.qcfg.maxResolution); // 품질 상한(하 1 / 중 1.5 / 상 2), 기존 상한 2는 넘지 않아요
    return Math.min(cap, Math.max(1, ((host.clientWidth || VIEW_W) * (window.devicePixelRatio || 1)) / VIEW_W));
  }

  getQuality(): Quality {
    return this.quality;
  }

  /** 품질을 바꿔요(새로고침 없이). 예전 품질의 텍스처는 전부 해제하고 새로 만들어요. */
  setQuality(q: Quality) {
    if (q === this.quality && this.ready) return;
    this.quality = q;
    this.qcfg = QUALITY_CONFIG[q];
    if (!this.ready || this.destroyed) return;
    this.artEpoch++;
    this.teardownArt();
    this.buildArt();
    this.refreshAvatarStyles();
    if (this.host && this.app.renderer) {
      const r = this.targetResolution(this.host);
      if (r !== this.app.renderer.resolution) this.app.renderer.resize(VIEW_W, VIEW_H, r);
    }
  }

  // ---------- 아트(배경·가구·조명·그림자) 만들기/해제 ----------
  /** 아트 텍스처: 만든 곳(씬)이 주인이라 teardownArt/destroy에서 한 번에 해제해요. */
  private artTexture(canvas: HTMLCanvasElement): Texture {
    const t = ownTex(canvas);
    this.artTex.push(t);
    this.artMade++;
    return t;
  }

  private redrawBackground() {
    if (!this.bgSprite) return;
    // 기존 텍스처는 artTex에 남겨 두고 품질 전환 teardown에서 한꺼번에 해제해요.
    this.bgSprite.texture = this.artTexture(drawBackground(this.qcfg.detail, this.mapId));
  }

  private mapFurniture(): Furniture[] {
    return getMap(this.mapId).furniture;
  }

  private refreshInteractables() {
    this.coffee = this.mapFurniture().find((f) => f.interactive === "coffee") ?? null;
  }

  /** 실사 가구 스프라이트 로드 후 footprint 앵커로 다시 배치해요. */
  private rebuildFurnitureSprites() {
    invalidateFurnitureCache();
    for (const sp of this.furnitureSprites) sp.destroy();
    this.furnitureSprites = [];
    this.spriteOwner.clear();
    this.plants = [];
    this.coffeeSprite = null;
    this.portalSprites = [];
    this.foodSprites = [];
    this.shopSprites = [];
    this.furnitureTex.clear();
    this.refreshInteractables();
    for (const it of this.mapFurniture()) this.addFurniture(it);
  }

  setSpeedMult(mult: number) {
    // 사이버트럭 2배 × 커피 1.05 = 2.1. 그 위는 잘라요.
    this.speedMult = Math.max(0.5, Math.min(MAX_SPEED_MULT, mult));
  }

  /** 지금 이동 배율(신발·탈것·커피). 테스트에서 확인해요. */
  getSpeedMult() {
    return this.speedMult;
  }

  /** 지금 서 있는 곳에서 일할 수 있는 판매대. 편집 중에는 없어요. */
  nearbyStation(): StationId | null {
    const me = this.me();
    if (!me || this.editMode) return null;
    const list = this.mapFurniture();
    const stations: StationId[] = this.mapId === "plaza" ? ["icecream", "hotdog"] : ["cafe"];
    for (const s of stations) if (nearStation(s, me.x, me.y, list)) return s;
    return null;
  }

  /** 맵 전환: 아트 다시 그리고 위치 맞춤 */
  setMap(mapId: MapId, x?: number, y?: number) {
    if (this.mapId === mapId && x === undefined) {
      this.syncAvatarVisibility();
      return;
    }
    this.mapId = mapId;
    if (this.selectedId) this.selectFurniture(null);
    this.path = [];
    this.pendingUse = null;
    this.lastPortalKey = "";
    this.lastSeatKey = "";
    this.lastSeatKind = null;
    this.artEpoch++;
    this.teardownArt();
    this.refreshInteractables();
    this.buildArt();
    const me = this.me();
    if (me) {
      me.mapId = mapId;
      if (x !== undefined && y !== undefined) {
        me.x = x;
        me.y = y;
        me.tx = x;
        me.ty = y;
        me.moving = false;
      }
    }
    this.syncAvatarVisibility();
  }

  getMapId(): MapId {
    return this.mapId;
  }

  private syncAvatarVisibility() {
    for (const a of this.avatars.values()) {
      const same = a.mapId === this.mapId;
      a.sprite.visible = same;
      a.overlay.visible = same;
      if (a.shadow) a.shadow.visible = same;
    }
  }

  private buildArt() {
    const cfg = this.qcfg;
    const epoch = this.artEpoch;
    const quality = this.quality;

    // 상 품질 텍스처·실사가구 lazy load
    if (cfg.detail >= 2 && !areTexturesLoaded() && !areTexturesLoading()) {
      preloadPhotorealTextures().then(() => {
        if (this.destroyed || this.artEpoch !== epoch || this.quality !== quality) return;
        if (this.qcfg.detail < 2) {
          unloadPhotorealTextures();
          return;
        }
        this.redrawBackground();
      });
    }
    if (cfg.detail >= 2 && !areFurnitureLoaded() && !areFurnitureLoading()) {
      preloadFurnitureSprites().then(() => {
        if (this.destroyed || this.artEpoch !== epoch || this.quality !== quality) return;
        if (this.qcfg.detail < 2) {
          unloadFurnitureSprites();
          return;
        }
        this.rebuildFurnitureSprites();
      });
    }

    if (this.bgSprite) this.bgSprite.texture = this.artTexture(drawBackground(cfg.detail, this.mapId));
    trimFurnitureCache(cfg.detail);
    this.refreshInteractables();
    this.portalSprites = [];
    this.foodSprites = [];
    this.shopSprites = [];
    for (const it of this.mapFurniture()) this.addFurniture(it);
    if (cfg.shadows) {
      this.shadowTex = this.artTexture(shadowCanvas());
      for (const a of this.avatars.values()) this.addShadow(a);
    }
    // 오피스 전용 창문 빛·고급 FX (광장은 공원 분위기만)
    if (this.mapId === "office") {
      if (cfg.lighting) this.buildLighting();
      if (cfg.postFx || cfg.floorReflect || cfg.volumetric || cfg.ambientOcclusion || cfg.dynamicLight) {
        this.highFx = createHighFxState();
        buildHighFx(this.highFx, this.lightLayer, this.world);
      }
    }
    this.drawSelection(); // 품질을 바꾸거나 배치가 바뀌어 다시 그려도 선택 표시는 남아요
  }

  private teardownArt() {
    // 고급 효과 먼저 해제 (텍스처 누수 방지)
    if (this.highFx) {
      teardownHighFx(this.highFx);
      this.highFx = null;
    }
    // 품질이 낮아지면 포토리얼·실사 가구 해제
    if (this.qcfg.detail < 2) {
      if (areTexturesLoaded()) unloadPhotorealTextures();
      if (areFurnitureLoaded()) unloadFurnitureSprites();
    }
    // 스프라이트를 먼저 떼고(텍스처 참조 끊기), 그다음 텍스처를 해제해요.
    if (this.bgSprite) this.bgSprite.texture = Texture.EMPTY;
    for (const sp of this.furnitureSprites) sp.destroy();
    this.furnitureSprites = [];
    this.spriteOwner.clear();
    this.coffeeSprite = null;
    this.portalSprites = [];
    this.foodSprites = [];
    this.shopSprites = [];
    this.plants = [];
    this.furnitureTex.clear();
    for (const a of this.avatars.values()) {
      a.shadow?.destroy();
      a.shadow = undefined;
    }
    for (const ch of [...this.lightLayer.removeChildren(), ...this.shadowLayer.removeChildren()]) ch.destroy();
    this.shaftsSprite = null;
    this.glowSprite = null;
    this.monitorGlows = [];
    this.dust = [];
    this.shadowTex = null;
    this.freeArt();
  }

  private freeArt() {
    for (const t of this.artTex) {
      t.destroy(true);
      this.artFreed++;
    }
    this.artTex = [];
  }

  private addShadow(a: Avatar) {
    if (!this.shadowTex || a.shadow) return;
    const sp = new Sprite(this.shadowTex);
    sp.anchor.set(0.5, 0.5);
    this.shadowLayer.addChild(sp);
    a.shadow = sp;
  }

  private buildLighting() {
    const high = this.qcfg.detail >= 2;
    const level = high ? 2 : 1;
    const lc = drawLighting(level);
    const mk = (c: HTMLCanvasElement, blend: "add" | "normal" | "screen", alpha = 1) => {
      const sp = new Sprite(this.artTexture(c));
      sp.blendMode = blend;
      sp.alpha = alpha;
      this.lightLayer.addChild(sp);
      return sp;
    };
    // 상 빛은 중보다 살짝만 세게 — 너무 불투명하면 가구가 가려져요.
    // 빛줄기는 screen 으로 섞어요(add 는 연한 가구색을 하얗게 날려요)
    this.shaftsSprite = mk(lc.shafts, "screen", high ? 0.62 : 0.7);
    this.glowSprite = mk(lc.glow, "add", 1);
    // 모니터 빛: 중은 고정, 상은 깜빡여요
    const mtex = this.artTexture(monitorGlowCanvas());
    monitorSpots().forEach((p, i) => {
      const sp = new Sprite(mtex);
      sp.anchor.set(0.5);
      sp.scale.set(0.6);
      sp.x = p.x;
      sp.y = p.y;
      sp.blendMode = "add";
      sp.alpha = 0.3;
      this.lightLayer.addChild(sp);
      this.monitorGlows.push({ sprite: sp, phase: i * 1.7 });
    });
    if (this.qcfg.envAnim) {
      // 빛줄기 속에서 떠다니는 먼지
      const dtex = this.artTexture(dotCanvas());
      const wins = shaftGeometry().length;
      for (let i = 0; i < 44; i++) {
        const sp = new Sprite(dtex);
        sp.anchor.set(0.5);
        sp.blendMode = "add";
        sp.alpha = 0;
        this.lightLayer.addChild(sp);
        const r = (k: number) => {
          const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
          return x - Math.floor(x);
        };
        this.dust.push({ sprite: sp, win: i % wins, t: r(1), s: r(2), z: 8 + r(3) * 56, vt: 0.012 + r(4) * 0.02, vs: (r(5) - 0.5) * 0.03, phase: r(6) * 6.28 });
      }
    }
    // 상은 highfx 색보정을 쓰므로 artfx 그레이딩을 또 올리지 않아요.
    if (!high) mk(lc.grade, "normal", 1);
  }

  /** 가상 조이스틱: 화면 방향 8방향(각 -1/0/1). 기존 이동 경로(stepMe)를 그대로 써서 서버 검증도 같아요. */
  setJoystick(sx: number, sy: number) {
    this.joy = { sx: Math.sign(sx), sy: Math.sign(sy) };
    if (sx || sy) {
      this.path = []; // 클릭 이동 중이어도 조이스틱이 먼저
      this.pendingUse = null;
      this.setFollow(null);
    }
  }

  destroy() {
    this.destroyed = true;
    this.resizeObs?.disconnect();
    this.resizeObs = null;
    this.joy = { sx: 0, sy: 0 };
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    // 고급 효과 먼저 해제
    if (this.highFx) {
      teardownHighFx(this.highFx);
      this.highFx = null;
    }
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
    for (const pack of this.rideTex.values()) {
      for (const row of pack.frames) for (const t of row) t.destroy(false);
      pack.sheet.destroy(true);
    }
    this.rideTex.clear();
    this.freeArt();
    this.furnitureTex.clear();
    this.emoteTex.clear();
    this.swearTex = null;
  }

  /** 테스트용: 텍스처 수명 상태 */
  textureStats() {
    return {
      avatarSheetsLive: this.sheetsMade - this.sheetsFreed,
      avatarSheetsMade: this.sheetsMade,
      avatarSheetsFreed: this.sheetsFreed,
      emoteKinds: this.emoteTex.size,
      furnitureTextures: this.furnitureTex.size,
      quality: this.quality,
      /** 품질 효과(배경·가구·조명·그림자) 텍스처: 지금 살아 있는 수 / 만든 수 / 해제한 수 */
      artTexturesLive: this.artMade - this.artFreed,
      artTexturesMade: this.artMade,
      artTexturesFreed: this.artFreed,
      /** 렌더러가 GPU에 올려 관리 중인 텍스처 수 */
      gpuTextures: (this.app.renderer as unknown as { texture?: { managedTextures?: unknown[] } })?.texture?.managedTextures?.filter(Boolean).length ?? -1, // Pixi는 해제한 칸을 null로 남겨서 null은 빼고 세요
      worldChildren: this.world.children.length,
      lightChildren: this.lightLayer.children.length,
      shadowChildren: this.shadowLayer.children.length,
      resolution: this.app.renderer?.resolution ?? 0,
      /** 상 품질 고급 효과 활성 여부 */
      highFxActive: this.highFx !== null,
    };
  }

  /** 공유 텍스처를 한 번만 만들어 돌려줘요. */
  private furnitureTexture(key: string, canvas: HTMLCanvasElement): Texture {
    let t = this.furnitureTex.get(key);
    if (!t) {
      t = ownTex(canvas);
      this.furnitureTex.set(key, t);
      this.artTex.push(t);
      this.artMade++;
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

  /** 비속어 문구 두 장. 애니메이션으로 바꾸지 않고, 서버가 고른 한 장만 보여요. */
  private swearTextures(): Texture[] {
    if (!this.swearTex) {
      this.swearTex = swearFrames().map((c) => ownTex(c));
      this.shared.push(...this.swearTex);
    }
    return this.swearTex;
  }

  private addFurniture(it: Furniture) {
    const override = FURNITURE_ART[it.kind];
    const corner = toScreen(it.x * TILE, it.y * TILE); // footprint 뒤쪽 꼭짓점
    // 깊이 정렬: footprint 가운데의 (x + y). 사람은 발 위치의 (x + y)라서
    // 가구보다 앞(화면 아래)에 서면 가구를 가리고, 뒤에 서면 가구에 가려져요.
    const depth = depthOf((it.x + it.w / 2) * TILE, (it.y + it.h / 2) * TILE);
    const layers: { sprite: Sprite; z: number; canvas?: HTMLCanvasElement }[] = [];
    if (override) {
      const sprite = Sprite.from(override.src);
      sprite.x = corner.x - it.h * TILE;
      sprite.y = corner.y - (override.offsetY ?? 0);
      layers.push({ sprite, z: depth });
    } else {
      const cached = cachedFurnitureArt(it, this.qcfg.detail);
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
      const seat = it.kind === "chair" || it.kind === "diningChair" || it.kind === "sofa" || it.kind === "sofaSet" || it.kind === "armchair" || it.kind === "stool";
      layers.push({ sprite: place(art.canvas, "base"), z: depth + (art.depthBias ?? 0) - (seat ? 1 : 0), canvas: art.canvas });
      if (art.front) layers.push({ sprite: place(art.front, "front"), z: depth + (art.frontBias ?? 1), canvas: art.front });
    }
    for (const { sprite, z, canvas } of layers) {
      sprite.zIndex = z;
      this.world.addChild(sprite);
      this.furnitureSprites.push(sprite);
      this.spriteOwner.set(sprite, { it, canvas });
    }
    if (it.kind === "plant" && this.qcfg.envAnim && !override) {
      // 식물은 화분 바닥을 기준으로 살랑살랑(상)
      const sp = layers[0].sprite;
      const tw = sp.texture.width;
      const th = sp.texture.height;
      const px = tw / 2;
      const py = th - 16 * ART_RES; // 화분 바닥(발자국 마름모 가운데)
      sp.pivot.set(px, py);
      sp.x += px / ART_RES;
      sp.y += py / ART_RES;
      this.plants.push({ sprite: sp, phase: it.x * 1.3 + it.y });
    }
    if (it.interactive) {
      const sp = layers[0].sprite;
      sp.eventMode = "static";
      sp.cursor = "pointer";
      if (it.interactive === "coffee") this.coffeeSprite = sp;
      if (it.interactive === "portal" && it.portalTo) this.portalSprites.push({ sprite: sp, to: it.portalTo });
      if (it.interactive === "food" && it.food) this.foodSprites.push({ sprite: sp, food: it.food, it });
      if (it.interactive === "shop") this.shopSprites.push({ sprite: sp, it });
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
      this.drawBadge(me); // 내 이름표에 왕관을 붙여요
      this.lastSent = { x: me.x, y: me.y, dir: me.dir, moving: false, at: 0 };
    }
  }

  upsertUser(u: UserState) {
    const existing = this.avatars.get(u.id);
    if (existing) {
      existing.mapId = u.mapId ?? "office";
      this.setRemoteTarget(u.id, u.x, u.y, u.dir, u.moving);
      this.setStatus(u.id, u.status);
      this.applyTimer(existing, u.timer);
      this.redrawAvatar(existing, u.avatar);
      this.ensureTestAvatar(u.id, u.avatar);
      this.setHeld(u.id, u.held ?? null);
      this.setRide(u.id, u.ride ?? null);
      this.syncAvatarVisibility();
      return;
    }
    const { sheet, frames } = this.makeFrames(u.avatar);
    const sprite = new Sprite(frames[0][0]);
    sprite.anchor.set(0.5, 1);
    sprite.sortableChildren = true;
    sprite.scale.set(this.avatarScale());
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
      style: { fontFamily: FONT, fontSize: 11, fontWeight: "700", fill: 0x5a3a48 },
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
      badgeText: "",
      emotes: [],
      phase: phaseOf(u.id),
      held: null,
      mapId: u.mapId ?? "office",
      ride: null,
    };
    this.avatars.set(u.id, a);
    this.ensureTestAvatar(u.id, u.avatar);
    this.addShadow(a);
    this.applyTimer(a, u.timer);
    this.setHeld(u.id, u.held ?? null);
    this.setRide(u.id, u.ride ?? null);
    this.syncAvatarVisibility();
    if (a.isMe) {
      this.mapId = a.mapId;
      this.lastSent = { x: a.x, y: a.y, dir: a.dir, moving: false, at: 0 };
    }
  }

  private ensureTestAvatar(id: string, cfg: AvatarConfig) {
    if (!isTestArt) return;
    const studioId = testCharacterOf(cfg);
    if (testAvatars.has(studioId)) return;
    const key = JSON.stringify(cfg);
    loadTestAvatar(studioId).then(() => {
      const a = this.avatars.get(id);
      if (!this.destroyed && a?.avatarKey === key) this.redrawAvatar(a, cfg, true);
    }).catch(() => this.cb.onNotice?.("캐릭터 그림을 불러오지 못했어요."));
  }

  /** 서버 warped: 같은 맵이면 위치만, 내 워프면 맵 전환 */
  applyWarp(id: string, mapId: MapId, x: number, y: number) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.mapId = mapId;
    a.x = x;
    a.y = y;
    a.tx = x;
    a.ty = y;
    a.moving = false;
    if (a.isMe) this.setMap(mapId, x, y);
    else this.syncAvatarVisibility();
  }

  /** 타고 있는 탈것. null이면 내려요. 캐릭터 시트는 바꾸지 않아요. */
  setRide(id: string, ride: RideId | null) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.ride = ride;
    if (!ride) {
      if (a.rideBack) a.rideBack.visible = false;
      if (a.rideFront) a.rideFront.visible = false;
    }
  }

  private rideFrames(id: RideId): Texture[][] {
    const hit = this.rideTex.get(id);
    if (hit) return hit.frames;
    const sheet = ownTex(buildRideSheet(id));
    const frames = Array.from({ length: RIDE_ROWS }, (_, row) =>
      Array.from({ length: RIDE_COLS }, (_, col) => new Texture({ source: sheet.source, frame: new Rectangle(col * RIDE_W, row * RIDE_H, RIDE_W, RIDE_H) })),
    );
    this.rideTex.set(id, { sheet, frames });
    return frames;
  }

  private ensureRideSprites(a: Avatar) {
    if (a.rideBack && a.rideFront) return;
    const make = () => {
      const s = new Sprite(Texture.EMPTY);
      s.anchor.set(0.5, RIDE_GROUND / RIDE_H);
      s.eventMode = "none";
      s.visible = false;
      this.world.addChild(s);
      return s;
    };
    a.rideBack = make();
    a.rideFront = make();
  }

  private layoutRide(a: Avatar, footX: number, footY: number, show: boolean, moving: boolean) {
    if (!a.ride || !show || !a.sprite.visible) {
      if (a.rideBack) a.rideBack.visible = false;
      if (a.rideFront) a.rideFront.visible = false;
      return;
    }
    this.ensureRideSprites(a);
    const pack = this.rideFrames(a.ride);
    const back = a.dir === "up" || a.dir === "left";
    const row = back ? 2 : 0;
    const frame = rideAnimFrame(a.ride, a.animT, moving);
    const flip = a.dir === "right" || a.dir === "left";
    const s = this.avatarScale();
    const rock = a.ride === "board" ? Math.sin(a.animT * RIDES.board.anim) * 0.08 : 0;
    for (const [sp, r] of [
      [a.rideBack, row],
      [a.rideFront, row + 1],
    ] as const) {
      if (!sp) continue;
      sp.visible = true;
      sp.texture = pack[r][frame] ?? pack[r][0];
      sp.x = footX;
      sp.y = footY;
      sp.scale.set(flip ? -s : s, s);
      sp.rotation = rock;
    }
    a.rideBack!.zIndex = a.sprite.zIndex - 1;
    a.rideFront!.zIndex = a.sprite.zIndex + 1;
  }

  /** 손에 든 커피/맨손 표시 */
  setHeld(id: string, item: HeldItem) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.held = item;
    if (a.heldNode) {
      a.heldNode.destroy({ children: true });
      a.heldNode = undefined;
    }
    if (!item) return;
    const cup = this.makeCupNode(item);
    a.sprite.addChild(cup);
    a.heldNode = cup;
    this.layoutHeld(a);
  }

  private makeCupNode(item: NonNullable<HeldItem>): Container {
    const root = new Container();
    const g = new Graphics();
    if (item === "icecream") {
      g.roundRect(-5, -8, 10, 8, 2).fill({ color: 0xf3d2a2 });
      g.circle(0, -12, 6).fill({ color: 0xffb7d5 });
      g.circle(-3, -16, 3.5).fill({ color: 0xfff6fb });
    } else if (item === "hotdog") {
      g.roundRect(-11, -12, 22, 8, 4).fill({ color: 0xf3d2a2 });
      g.roundRect(-9, -11, 18, 5, 2).fill({ color: 0xc45a3a });
      g.roundRect(-8, -10.5, 16, 1.4, 0.6).fill({ color: 0xf2e37a });
    } else if (item === "iced") {
      // 아이스 아메리카노: 투명 컵 + 진한 커피 + 얼음 + 빨대 (얼음 덩어리처럼 안 보이게)
      g.roundRect(-7, -20, 14, 18, 2).fill({ color: 0xdce8f5, alpha: 0.55 });
      g.roundRect(-6, -12, 12, 9, 1.5).fill({ color: 0x3a2418 }); // 커피
      g.roundRect(-6, -14, 12, 3, 1).fill({ color: 0x5a3a28, alpha: 0.85 }); // 수면
      // 얼음 조각(커피 위)
      g.roundRect(-5, -17, 3.2, 3.2, 0.6).fill({ color: 0xffffff, alpha: 0.85 });
      g.roundRect(-1.2, -18.2, 3.6, 3.4, 0.6).fill({ color: 0xe8f6ff, alpha: 0.9 });
      g.roundRect(2.4, -16.5, 2.8, 2.8, 0.5).fill({ color: 0xffffff, alpha: 0.75 });
      // 컵 하이라이트
      g.rect(-5.5, -18, 1.5, 14).fill({ color: 0xffffff, alpha: 0.28 });
      // 뚜껑 + 빨대
      g.roundRect(-7.2, -21, 14.4, 2.5, 1).fill({ color: 0xffffff });
      g.roundRect(1.5, -30, 1.8, 10, 0.8).fill({ color: 0xff8fb1 });
      g.circle(2.4, -30.5, 1.4).fill({ color: 0xff6f91 });
      // 홀더 밴드
      g.roundRect(-7.5, -7, 15, 3.5, 1).fill({ color: 0xd4a574 });
    } else {
      // 핫 아메리카노: 종이컵 + 김
      g.roundRect(-6, -18, 12, 16, 2).fill({ color: 0xf5f0e8 });
      g.roundRect(-5, -16, 10, 12, 1.5).fill({ color: 0x4a2c1a });
      g.circle(-2, -22, 2).fill({ color: 0xffffff, alpha: 0.35 });
      g.circle(2, -25, 1.5).fill({ color: 0xffffff, alpha: 0.28 });
      g.roundRect(-6.5, -19, 13, 3, 1).fill({ color: 0x2a1f2e });
      g.roundRect(-7, -6, 14, 4, 1).fill({ color: 0xd4a574 });
    }
    root.addChild(g);
    return root;
  }

  private layoutHeld(a: Avatar) {
    const n = a.heldNode;
    if (!n) return;
    // 앵커가 발(0.5,1)이라 로컬 y는 음수 = 위
    const fh = this.avatarFrameH();
    const handY = -fh * 0.42;
    switch (a.dir) {
      case "down":
        n.x = 14;
        n.y = handY;
        n.zIndex = 2;
        break;
      case "up":
        n.x = -12;
        n.y = handY - 2;
        n.zIndex = -1;
        break;
      case "left":
        n.x = -16;
        n.y = handY;
        n.zIndex = 2;
        break;
      case "right":
        n.x = 16;
        n.y = handY;
        n.zIndex = 2;
        break;
    }
  }

  private avatarScale() {
    if (isTestArt) return 0.458;
    // HQ 프레임이 커서 스케일만 줄여, 화면上 비율은 중(CHAR_SCALE)과 같게 맞춰요
    return this.quality === "high" ? CHAR_SCALE * (FRAME_H / FRAME_H_HQ) : CHAR_SCALE;
  }

  private avatarFrameH() {
    if (isTestArt) return 144;
    return this.quality === "high" ? FRAME_H_HQ : FRAME_H;
  }

  private makeFrames(cfg: AvatarConfig): { sheet: Texture; frames: Texture[][] } {
    if (isTestArt) {
      const atlas = testAvatars.get(testCharacterOf(cfg));
      if (atlas) {
        const sheet = ownTex(atlas);
        sheet.source.scaleMode = "nearest";
        this.sheetsMade++;
        return { sheet, frames: DIR_ROWS.map((_, row) => [0, 1, 2, 3].map(f => new Texture({ source: sheet.source, frame: new Rectangle(f * 112, row * 144, 112, 144) }))) };
      }
    }
    const hq = this.quality === "high";
    const fw = hq ? FRAME_W_HQ : FRAME_W;
    const fh = hq ? FRAME_H_HQ : FRAME_H;
    const sheet = ownTex(hq ? buildAvatarSheetHq(cfg) : buildAvatarSheet(cfg));
    if (hq) sheet.source.scaleMode = "linear";
    this.sheetsMade++;
    const cols = hq ? 3 : SIT_FRAME + 1;
    const frames = DIR_ROWS.map((_, row) =>
      Array.from({ length: cols }, (_, f) => new Texture({ source: sheet.source, frame: new Rectangle(f * fw, row * fh, fw, fh) })),
    );
    return { sheet, frames };
  }

  /** 품질 전환 시 전원 아바타를 해당 품질 시트로 다시 그려요. */
  private refreshAvatarStyles() {
    for (const a of this.avatars.values()) {
      const old = { sheet: a.sheet, frames: a.frames };
      const next = this.makeFrames(JSON.parse(a.avatarKey) as AvatarConfig);
      a.frames = next.frames;
      a.sheet = next.sheet;
      a.sprite.scale.set(this.avatarScale());
      a.sprite.texture = next.frames[DIR_ROWS.indexOf(a.dir) >= 0 ? DIR_ROWS.indexOf(a.dir) : 0][0];
      for (const row of old.frames) for (const t of row) t.destroy(false);
      old.sheet.destroy(true);
      this.sheetsFreed++;
    }
  }

  /** 아바타 시트와 거기서 자른 프레임 텍스처를 모두 해제해요(소스는 시트가 주인). */
  private freeAvatarTextures(a: Avatar) {
    for (const row of a.frames) for (const t of row) t.destroy(false);
    a.sheet.destroy(true);
    this.sheetsFreed++;
  }

  /** 모양(파츠)이 바뀐 사람은 새 시트로 다시 그리고 예전 텍스처를 해제해요. */
  private redrawAvatar(a: Avatar, cfg: AvatarConfig, force = false) {
    const key = JSON.stringify(cfg);
    if (!force && key === a.avatarKey) return;
    const old = { sheet: a.sheet, frames: a.frames };
    const next = this.makeFrames(cfg);
    a.frames = next.frames;
    a.sheet = next.sheet;
    a.avatarKey = key;
    a.sprite.scale.set(this.avatarScale());
    a.sprite.texture = next.frames[DIR_ROWS.indexOf(a.dir) >= 0 ? DIR_ROWS.indexOf(a.dir) : 0][0];
    for (const row of old.frames) for (const t of row) t.destroy(false);
    old.sheet.destroy(true);
    this.sheetsFreed++;
  }

  removeUser(id: string) {
    const a = this.avatars.get(id);
    if (!a) return;
    a.shadow?.destroy(); // 그림자 텍스처는 씬이 주인이라 스프라이트만 없애요
    a.rideBack?.destroy();
    a.rideFront?.destroy();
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
    if (!a.timer) {
      a.timerSecs = -2;
      this.refreshTimer(a, performance.now());
    } else this.drawBadge(a);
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
      // 타이머가 없으면 상태 글자를 보여 줘요(상태 버튼·자동 자리 비움·앉기 등으로 바뀐 상태)
      a.timerTag.text = STATUS_LABEL[a.status];
      a.timerTag.style.fill = STATUS_TEXT_COLOR[a.status];
      a.timerTag.visible = true;
    }
    this.drawBadge(a);
  }

  /** 둥근 말풍선 이름표: [왕관(나)] [상태 점] 이름 [상태 글자/타이머] + 아래 꼬리. 중심(0,0) 기준 가로 가운데 정렬. */
  private drawBadge(a: Avatar) {
    const R = 3.6; // 상태 점 반지름
    const gap = 5;
    const padX = 8;
    const h = 20;
    const crownW = a.isMe ? 13 : 0;
    const timerW = a.timerTag.visible ? 7 + a.timerTag.width : 0;
    const w = padX + crownW + R * 2 + gap + a.nameTag.width + timerW + padX;
    const x0 = -w / 2;
    const col = STATUS_COLOR[a.status];
    const g0 = a.nameBg;
    g0.clear();
    // 살짝 아래 그림자 → 꼬리 → 알약 → 꼬리 이음새 가리기
    g0.roundRect(x0, -h / 2 + 1.5, w, h, h / 2).fill({ color: 0xb06a80, alpha: 0.16 });
    g0.poly([-4.5, h / 2 - 1, 4.5, h / 2 - 1, 0, h / 2 + 4.6]).fill(0xffffff).stroke({ width: 1.4, color: 0xf2b4c6, join: "round" });
    g0.roundRect(x0, -h / 2, w, h, h / 2).fill({ color: 0xffffff, alpha: 0.97 }).stroke({ width: 1.4, color: 0xf2b4c6 });
    g0.rect(-3.6, h / 2 - 2, 7.2, 2.6).fill(0xffffff);
    const g = a.badge;
    g.clear();
    let cx = x0 + padX;
    if (a.isMe) {
      // 왕관(내 캐릭터)
      g.poly([cx, 3.6, cx, -3, cx + 2.6, -0.6, cx + 5, -4, cx + 7.4, -0.6, cx + 10, -3, cx + 10, 3.6])
        .fill(0xffc83d)
        .stroke({ width: 1, color: 0xd9962b, join: "round" });
      g.circle(cx + 5, 0.9, 1).fill(0xff6f91);
      cx += crownW;
    }
    // 상태 점(집중 중=빨강, 자리 비움=회색, 대화 가능=초록)
    g.circle(cx + R, 0, R + 1.2).fill({ color: col, alpha: 0.22 });
    g.circle(cx + R, 0, R).fill(col);
    g.circle(cx + R - 1, -1, 1).fill({ color: 0xffffff, alpha: 0.7 });
    a.nameTag.x = cx + R * 2 + gap;
    a.nameTag.y = 0;
    a.timerTag.x = a.nameTag.x + a.nameTag.width + 7;
    a.timerTag.y = 0;
    a.badgeStatus = a.status;
    a.badgeText = a.timerTag.text;
    // 접근성 라벨: 집중 타이머면 "이름 집중 중 mm:ss", 휴식이면 "이름 대화 가능, 휴식 mm:ss"처럼 상태와 남은 시간을 한 번씩만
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

  showEmote(id: string, e: Emote, mark?: SwearMark) {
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
    } else if (e === "anger") {
      const s = new Sprite(this.emoteTextures("anger")[0]);
      s.anchor.set(0.5, 1);
      s.scale.set(ANGER_SCALE);
      a.overlay.addChild(s);
      a.emotes.push({ node: s, t: 0 });
    } else if (e === "swear") {
      const s = new Sprite(this.swearTextures()[mark === 1 ? 1 : 0]);
      s.anchor.set(0.5, 1);
      s.scale.set(SWEAR_SCALE);
      a.overlay.addChild(s);
      a.emotes.push({ node: s, t: 0 });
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
    if (!this.coffee) return;
    const top = toScreen((this.coffee.x + 0.5) * TILE, (this.coffee.y + 0.45) * TILE, 78);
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

  /**
   * 자리 가구로 걸어가요. 누른 칸이 그 자리 안이면 그 칸(2칸 벤치의 가운데 포함)을 먼저 고르고,
   * 아니면 가까운 칸으로 가요. 그 칸에 도착해 멈추면 앉은 자세와 상태가 확정돼요.
   */
  private approachSeat(it: Furniture, tx: number, ty: number) {
    const tiles: [number, number][] = [];
    for (let y = it.y; y < it.y + it.h; y++) for (let x = it.x; x < it.x + it.w; x++) tiles.push([x, y]);
    const me = this.me();
    const inside = tx >= it.x && tx < it.x + it.w && ty >= it.y && ty < it.y + it.h;
    tiles.sort((a, b) => {
      const score = ([x, y]: [number, number]) => {
        const prefer = inside && x === tx && y === ty ? -1_000_000 : 0;
        const dist = me ? Math.hypot((x + 0.5) * TILE - me.x, (y + 0.5) * TILE - me.y) : 0;
        return prefer + dist;
      };
      return score(a) - score(b);
    });
    let walked = false;
    for (const [x, y] of tiles) {
      if (this.seatTaken(x, y)) continue;
      if (this.walkToTile(x, y)) {
        walked = true;
        break;
      }
    }
    if (!walked && tiles.some(([x, y]) => this.seatTaken(x, y))) this.cb.onNotice?.("그 자리는 이미 누가 앉아 있어요.");
  }

  /**
   * 물건 쪽으로 걸어가요. 이미 근처면 바로 쓰고, 멀면 도착해서 멈췄을 때 사용이 확정돼요.
   * 커피·포탈·푸드트럭·상점의 가까운 거리 기준은 클릭할 때와 같아요.
   */
  private beginUse(tx: number, ty: number, use: Omit<PendingUse, "mapId">) {
    const me = this.me();
    if (!me) return;
    const full: PendingUse = { ...use, mapId: this.mapId };
    if (Math.hypot(me.x - use.cx, me.y - use.cy) < use.reach) {
      this.pendingUse = null;
      this.finishUse(me, full);
      return;
    }
    if (!this.walkToTile(tx, ty)) return;
    this.pendingUse = full;
  }

  private finishUse(me: Avatar, use: PendingUse) {
    if (use.face) me.dir = use.face;
    if (use.kind === "warp") {
      if (use.warpTo) this.cb.onWarp(use.warpTo);
      return;
    }
    if (use.kind === "food") this.cb.onInteract("food", use.food);
    else this.cb.onInteract(use.kind);
  }

  /** 걸어가던 물건 근처에 멈추면 사용을 확정해요. 길이 남아 있으면 아직 도착 전이에요. */
  private confirmPendingUse(me: Avatar, moving: boolean, x0: number, y0: number) {
    const use = this.pendingUse;
    if (!use) return;
    const stopped = !moving && this.path.length === 0;
    const stuck = moving && this.path.length > 0 && me.x === x0 && me.y === y0;
    if (!stopped && !stuck) return;
    this.pendingUse = null;
    if (use.mapId !== this.mapId) return;
    if (Math.hypot(me.x - use.cx, me.y - use.cy) < use.reach) this.finishUse(me, use);
  }

  /** 맨 위에 그려진 가구 그림. 불투명한 곳이 자리(의자·벤치·소파)면 그 가구, 다른 가구면 null. */
  private seatSpriteAt(pos: { x: number; y: number }): Furniture | null {
    const sprites = [...this.spriteOwner.keys()].sort((a, b) => b.zIndex - a.zIndex);
    for (const sp of sprites) {
      const own = this.spriteOwner.get(sp)!;
      if (own.it.kind === "rug" || (isTestArt && !own.it.seat && !own.it.solid && !testSpecs.get(own.it.id)?.block)) continue;
      if (!this.hitOpaque(sp, own.canvas, pos)) continue;
      if (own.it.seat) return own.it;
      // 소파 세트 그림이 방석 칸을 가리면, 그 아래 누른 방석을 찾아요.
      if (own.it.kind === "sofaSet") continue;
      return null;
    }
    return null;
  }

  getFollow() {
    return this.followId;
  }

  /** 상대를 따라가요. null이면 해제. 직접 걸으면 이것도 풀려요. */
  setFollow(id: string | null) {
    if (id && (id === this.meId || !this.avatars.has(id))) id = null;
    if (this.followId === id) return;
    this.followId = id;
    this.followTrail = [];
    this.followGoal = null;
    this.followBlocked = null;
    this.followSeatKey = "";
    if (id) {
      this.path = [];
      this.pendingUse = null;
    }
    this.cb.onFollow?.(id);
  }

  /** 그 앉는 칸에 나 말고 다른 사람이 있는지 */
  private seatTaken(tx: number, ty: number, exceptId?: string): boolean {
    for (const a of this.avatars.values()) {
      if (a.id === this.meId || a.id === exceptId || a.mapId !== this.mapId) continue;
      if (Math.floor(a.x / TILE) === tx && Math.floor(a.y / TILE) === ty) return true;
    }
    return false;
  }

  /** 앉은 사람 옆의 빈 자리. 같은 가구의 옆칸을 먼저, 없으면 두 칸 안의 빈 자리. */
  private emptySeatNear(tx: number, ty: number, exceptId: string): [number, number] | null {
    const seats: [number, number, number][] = [];
    for (const it of this.mapFurniture()) {
      if (!it.seat) continue;
      for (let y = it.y; y < it.y + it.h; y++) {
        for (let x = it.x; x < it.x + it.w; x++) {
          if (x === tx && y === ty) continue;
          const dist = Math.abs(x - tx) + Math.abs(y - ty);
          if (dist < 1 || dist > 2 || this.seatTaken(x, y, exceptId)) continue;
          seats.push([x, y, dist]);
        }
      }
    }
    seats.sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
    return seats[0] ? [seats[0][0], seats[0][1]] : null;
  }

  private behindTile(target: Avatar, steps: number): { x: number; y: number } | null {
    const behind: Record<Dir, [number, number]> = { right: [-1, 1], left: [1, -1], up: [1, 1], down: [-1, -1] };
    const [dx, dy] = behind[target.dir];
    const tx = Math.floor(target.x / TILE);
    const ty = Math.floor(target.y / TILE);
    for (let n = steps; n >= 1; n--) {
      const x = tx + dx * n;
      const y = ty + dy * n;
      if (!tileBlocked(x, y, this.mapId)) return { x, y };
    }
    return null;
  }

  /** 상대가 걸어온 칸을 기억해서 두 칸 뒤를 따라가고, 앉으면 옆자리에 앉아요. */
  private steerFollow(me: Avatar) {
    const id = this.followId;
    if (!id) return;
    const target = this.avatars.get(id);
    if (!target || target.mapId !== this.mapId) {
      this.setFollow(null);
      this.cb.onNotice?.("상대를 놓쳐서 따라가기를 멈췄어요.");
      return;
    }
    const tx = Math.floor(target.x / TILE);
    const ty = Math.floor(target.y / TILE);
    const prev = this.followTrail[this.followTrail.length - 1];
    if (!prev || prev.x !== tx || prev.y !== ty) {
      this.followTrail.push({ x: tx, y: ty });
      if (this.followTrail.length > 30) this.followTrail.shift();
      this.followBlocked = null;
    }
    const settled = !target.moving && Math.hypot(target.tx - target.x, target.ty - target.y) < 4;
    const sitting = settled && !!seatAt(target.x, target.y, this.mapId);
    let goal: { x: number; y: number } | null = null;
    if (sitting) {
      const seat = this.emptySeatNear(tx, ty, id);
      const key = `${tx},${ty}`;
      if (this.followSeatKey !== key) {
        this.followSeatKey = key;
        if (!seat) this.cb.onNotice?.("옆에 빈자리가 없어요.");
      }
      goal = seat ? { x: seat[0], y: seat[1] } : this.behindTile(target, 2);
    } else {
      this.followSeatKey = "";
      const i = this.followTrail.length - 1 - 2;
      goal = i >= 0 ? this.followTrail[i] : this.behindTile(target, 2);
    }
    if (!goal || (this.followBlocked && this.followBlocked.x === goal.x && this.followBlocked.y === goal.y)) return;
    if (Math.floor(me.x / TILE) === goal.x && Math.floor(me.y / TILE) === goal.y && this.path.length === 0) return;
    if (this.followGoal && this.followGoal.x === goal.x && this.followGoal.y === goal.y && this.path.length) return;
    this.followGoal = goal;
    this.walkToTile(goal.x, goal.y);
  }

  /** 다른 사람의 그림 위를 눌렀는지 */
  private personAt(pos: { x: number; y: number }): Avatar | null {
    const scale = this.avatarScale();
    const w = (isTestArt ? 112 : FRAME_W) * scale * 0.72;
    const h = this.avatarFrameH() * scale * 0.92;
    let best: Avatar | null = null;
    let bestY = -Infinity;
    for (const a of this.avatars.values()) {
      if (a.isMe || a.mapId !== this.mapId) continue;
      const sitting = !a.moving && !!seatAt(a.x, a.y, a.mapId);
      const p = toScreen(a.x, a.y, sitting ? 10 : 0);
      if (pos.x < p.x - w / 2 || pos.x > p.x + w / 2 || pos.y > p.y + 6 || pos.y < p.y - h) continue;
      if (p.y >= bestY) {
        best = a;
        bestY = p.y;
      }
    }
    return best;
  }

  /** 테스트/접근성용: 특정 타일로 걸어가기 */
  walkToTile(tx: number, ty: number): boolean {
    const me = this.me();
    if (!me) return false;
    this.pendingUse = null;
    const p = planPath(me.x, me.y, tx, ty, this.mapId);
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
    this.pendingUse = null;
    if (this.followGoal) {
      this.followBlocked = this.followGoal;
      this.followGoal = null;
    }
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
      this.pendingUse = null;
      this.setFollow(null);
    }
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onBlur = () => this.keys.clear();

  private me() {
    return this.meId ? this.avatars.get(this.meId) : undefined;
  }

  private hitSprite(sp: Sprite, pos: { x: number; y: number }) {
    return pos.x >= sp.x && pos.x < sp.x + sp.width && pos.y >= sp.y && pos.y < sp.y + sp.height;
  }

  // ---------- 터치 탭 판정 ----------
  // 마우스는 누르는 순간 바로 움직이고, 터치는 "손가락을 뗄 때" 한 번만 움직여요.
  // 손가락이 둘 이상 닿았거나(핀치), 10px 넘게 끌었거나(드래그), 0.7초 넘게 눌렀으면 탭이 아니라서 캐릭터가 움직이지 않아요.
  private touchIds = new Set<number>();
  private tapTouch: { id: number; x: number; y: number; t: number; cancelled: boolean } | null = null;

  private onStageDown(e: FederatedPointerEvent) {
    if (this.editMode) {
      if (e.pointerType === "touch") {
        this.touchIds.add(e.pointerId);
        if (this.touchIds.size > 1) {
          this.endDrag(false);
          if (this.tapTouch) this.tapTouch.cancelled = true;
          return;
        }
      }
      this.onEditDown(e);
      return;
    }
    if (e.pointerType !== "touch") {
      this.onPointer(e);
      return;
    }
    this.touchIds.add(e.pointerId);
    if (this.touchIds.size > 1) {
      if (this.tapTouch) this.tapTouch.cancelled = true;
      else this.tapTouch = { id: -1, x: 0, y: 0, t: 0, cancelled: true };
      return;
    }
    this.tapTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), cancelled: false };
  }

  private onStageMove(e: FederatedPointerEvent) {
    if (this.drag && e.pointerId === this.drag.pointerId) {
      this.updateDrag(e);
      if (this.drag?.moved && this.tapTouch) this.tapTouch.cancelled = true;
      return;
    }
    const tp = this.tapTouch;
    if (!tp || tp.cancelled || e.pointerId !== tp.id) return;
    if (Math.hypot(e.clientX - tp.x, e.clientY - tp.y) > 10) tp.cancelled = true;
  }

  private onStageUp(e: FederatedPointerEvent, cancel = false) {
    if (this.drag && this.drag.pointerId === e.pointerId) {
      const moved = this.drag.moved;
      this.endDrag(!cancel && moved);
      if (e.pointerType === "touch") {
        this.touchIds.delete(e.pointerId);
        this.tapTouch = null;
        if (!cancel && !moved) this.onPointer(e);
      }
      return;
    }
    if (e.pointerType !== "touch") return;
    this.touchIds.delete(e.pointerId);
    const tp = this.tapTouch;
    if (tp && tp.id === e.pointerId) {
      this.tapTouch = null;
      if (!cancel && !tp.cancelled && this.touchIds.size === 0 && performance.now() - tp.t < 700) this.onPointer(e);
    } else if (this.touchIds.size === 0) this.tapTouch = null;
  }

  private onPointer(e: FederatedPointerEvent) {
    const me = this.me();
    if (!me) return;
    const pos = e.getLocalPosition(this.app.stage);
    // 좌석 중심 클릭 판정은 등받이·상판 그림보다 먼저 처리합니다.
    if (isTestArt && !this.editMode) {
      const hit = this.mapFurniture().filter(it => it.seat).map(it => {
        const sit = testSpecs.get(it.id)?.sit;
        return sit ? { it, d: Math.hypot(pos.x - sit[0] * testScale, pos.y - (sit[1] * testScale - 8)) } : null;
      }).filter((v): v is { it: Furniture; d: number } => v !== null).sort((a, b) => a.d - b.d)[0];
      if (hit && hit.d <= 16) {
        this.approachSeat(hit.it, hit.it.x, hit.it.y);
        return;
      }
    }
    if (isTestArt) {
      // 커피 그림 뒤의 카운터는 막힌 가구지만 머신 자체 클릭은 허용합니다.
      if (this.coffeeSprite && this.hitOpaque(this.coffeeSprite, this.spriteOwner.get(this.coffeeSprite)?.canvas, pos)) {
        const c = this.coffee;
        if (c) {
          const fd = FACING_DELTA[c.facing ?? "S"];
          this.beginUse(c.x + fd[0], c.y + fd[1], {
            cx: c.x * TILE + TILE / 2, cy: c.y * TILE + TILE / 2,
            reach: TILE * 3.4, face: FACING_DIR[OPPOSITE[c.facing ?? "S"]], kind: "coffee",
          });
          return;
        }
      }
      const top = [...this.spriteOwner.entries()].sort(([a], [b]) => b.zIndex - a.zIndex)
        .find(([sp, own]) => own.it.kind !== "rug" && (own.it.seat || own.it.solid || testSpecs.get(own.it.id)?.block) && this.hitOpaque(sp, own.canvas, pos));
      if (top && top[1].it.interactive !== "coffee" && (top[1].it.solid || testSpecs.get(top[1].it.id)?.block)) return;
    }
    if (!this.editMode) {
      const person = this.personAt(pos);
      if (person) {
        const menuW = 188;
        const menuH = 112;
        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - menuW - 8));
        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - menuH - 8));
        this.cb.onPerson?.(person.id, person.nameTag.text, x, y);
        return;
      }
      this.setFollow(null);
    }
    if (this.editMode) {
      // 터치로 짧게 누른 경우. 끌어서 옮기기는 onEditDown 에서 처리해요.
      const hit = this.pickFurniture(pos);
      this.selectFurniture(hit ? hit.id : null);
      return;
    }
    const c = this.coffee;
    // 커피머신 클릭. 멀면 앞칸까지 걸어가고, 도착하면 커피를 들거나 내려놓아요.
    const cs = this.coffeeSprite;
    if (c && cs && this.hitOpaque(cs, this.spriteOwner.get(cs)?.canvas, pos)) {
      const fd = FACING_DELTA[c.facing ?? "S"];
      // The illustration machine sits on the solid cafe counter. Approach from the aisle, never the counter tile.
      const targetX = c.x + fd[0];
      const targetY = c.y + fd[1];
      this.beginUse(targetX, targetY, {
        cx: c.x * TILE + TILE / 2,
        cy: c.y * TILE + TILE / 2,
        reach: TILE * (isTestArt ? 3.4 : 2.6),
        face: FACING_DIR[OPPOSITE[c.facing ?? "S"]],
        kind: "coffee",
      });
      return;
    }
    for (const p of this.portalSprites) {
      if (!this.hitSprite(p.sprite, pos)) continue;
      const portal = this.mapFurniture().find((f) => f.interactive === "portal" && f.portalTo === p.to);
      if (portal) {
        this.beginUse(portal.x, Math.max(0, portal.y - 1), {
          cx: (portal.x + portal.w / 2) * TILE,
          cy: (portal.y + portal.h / 2) * TILE,
          reach: TILE * 2.8,
          kind: "warp",
          warpTo: p.to,
        });
      }
      return;
    }
    // 화면 → 바닥 좌표. 푸드트럭 그림 전체가 클릭을 삼키지 않게, 문 안 칸을 누르면 그 안으로 걸어 들어가요.
    const fl = toFloor(pos.x, pos.y);
    const tx = Math.floor(fl.x / TILE);
    const ty = Math.floor(fl.y / TILE);
    if (interiorFoodTruck(tx, ty, this.mapId)) {
      this.walkToTile(tx, ty);
      return;
    }
    for (const f of this.foodSprites) {
      if (!this.hitSprite(f.sprite, pos)) continue;
      this.beginUse(f.it.x, f.it.y + f.it.h, {
        cx: (f.it.x + f.it.w / 2) * TILE,
        cy: (f.it.y + f.it.h / 2) * TILE,
        reach: TILE * 3,
        kind: "food",
        food: f.food,
      });
      return;
    }
    for (const s of this.shopSprites) {
      if (!this.hitSprite(s.sprite, pos)) continue;
      this.beginUse(s.it.x, s.it.y + s.it.h, {
        cx: (s.it.x + s.it.w / 2) * TILE,
        cy: (s.it.y + s.it.h / 2) * TILE,
        reach: TILE * 3.2,
        kind: "shop",
      });
      return;
    }
    // 의자·벤치·소파: 그림(등받이)이나 자리 칸을 누르면 그 칸으로 걸어가요. 도착해서 멈추면 앉기가 확정돼요.
    const drawnSeat = this.seatSpriteAt(pos);
    if (drawnSeat) {
      this.approachSeat(drawnSeat, isTestArt ? drawnSeat.x : tx, isTestArt ? drawnSeat.y : ty);
      return;
    }
    const seatHere = this.mapFurniture().find(
      (it) => it.seat && tx >= it.x && tx < it.x + it.w && ty >= it.y && ty < it.y + it.h,
    );
    if (seatHere) {
      this.approachSeat(seatHere, tx, ty);
      return;
    }
    const nearSeat = this.mapFurniture().find((it) => {
      if (!it.seat) return false;
      const sx = it.x + Math.floor(it.w / 2);
      const sy = it.y + Math.floor(it.h / 2);
      return Math.abs(sx - tx) + Math.abs(sy - ty) <= 1;
    });
    if (nearSeat) {
      this.approachSeat(nearSeat, tx, ty);
      return;
    }

    if (tileBlocked(tx, ty, this.mapId)) return;
    this.walkToTile(tx, ty);
  }

  // ---------- 편집 모드 ----------
  /** 편집 모드 켜기/끄기. 켜져 있으면 맵을 눌러도 걸어가지 않고 가구를 골라요(키보드·조이스틱 이동은 그대로). */
  setEditMode(on: boolean) {
    this.editMode = on;
    if (!on) {
      this.endDrag(false);
      this.revertEditPreview();
      this.selectFurniture(null);
    }
    if (this.app.canvas) this.app.canvas.dataset.edit = on ? "on" : "off";
  }
  isEditMode() {
    return this.editMode;
  }
  getSelectedId() {
    return this.selectedId;
  }
  /** 가구 고르기(테스트·키보드에서도 써요). 편집할 수 없는 가구면 무시해요. */
  selectFurniture(id: string | null) {
    const t = id ? editTarget(this.mapFurniture(), id) : undefined;
    this.selectedId = t ? t.id : null;
    this.drawSelection();
    this.cb.onEditSelect?.(t ? { ...t } : null);
  }

  /** 다른 사람이 바꾼 배치를 받거나 내가 바꾼 결과가 오면 그 맵 가구를 바꾸고, 지금 보는 맵이면 다시 그려요. */
  applyLayout(mapId: MapId, furniture: Furniture[]) {
    if (JSON.stringify(getMap(mapId).furniture) === JSON.stringify(furniture)) return; // 그대로면 다시 그리지 않아요
    if (mapId === this.mapId) {
      this.drag = null;
      this.pendingPreview = null;
    }
    setMapFurniture(mapId, furniture);
    if (mapId !== this.mapId || !this.ready || this.destroyed) return;
    this.artEpoch++;
    this.teardownArt();
    this.refreshInteractables();
    this.buildArt();
    if (this.selectedId) this.selectFurniture(this.selectedId);
  }

  /** 편집 모드: 가구를 누르면 고르고, 끌면 칸 단위로 옮겨요. 마우스와 터치가 같아요. */
  private onEditDown(e: FederatedPointerEvent) {
    if (this.pendingPreview) this.revertEditPreview();
    const pos = e.getLocalPosition(this.app.stage);
    const hit = this.pickFurniture(pos);
    if (!hit) {
      if (e.pointerType === "touch") this.tapTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), cancelled: false };
      else this.selectFurniture(null);
      return;
    }
    const fl = toFloor(pos.x, pos.y);
    this.drag = {
      pointerId: e.pointerId,
      id: hit.id,
      ox: hit.x,
      oy: hit.y,
      grabTx: Math.floor(fl.x / TILE),
      grabTy: Math.floor(fl.y / TILE),
      px: hit.x,
      py: hit.y,
      moved: false,
      bases: this.captureSprites(hit),
    };
    if (e.pointerType !== "touch") this.selectFurniture(hit.id);
    else this.tapTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), cancelled: false };
  }

  private updateDrag(e: FederatedPointerEvent) {
    const d = this.drag;
    if (!d) return;
    const pos = e.getLocalPosition(this.app.stage);
    const fl = toFloor(pos.x, pos.y);
    const nx = d.ox + (Math.floor(fl.x / TILE) - d.grabTx);
    const ny = d.oy + (Math.floor(fl.y / TILE) - d.grabTy);
    if (nx === d.px && ny === d.py) return;
    if (!this.canPlace(d.id, nx, ny)) return;
    d.px = nx;
    d.py = ny;
    d.moved = d.moved || nx !== d.ox || ny !== d.oy;
    if (d.moved && this.selectedId !== d.id) this.selectFurniture(d.id);
    this.shiftSprites(d);
    this.drawSelection();
  }

  private endDrag(commit: boolean) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (commit && (d.px !== d.ox || d.py !== d.oy)) {
      this.pendingPreview = d;
      this.cb.onEditMove?.(d.id, d.px, d.py);
      return;
    }
    this.restoreSprites(d);
    this.drawSelection();
  }

  /** 서버가 옮기기를 거절하면 끌어 두었던 그림을 원래 자리로 돌려요. */
  revertEditPreview() {
    const d = this.pendingPreview;
    this.pendingPreview = null;
    if (this.drag) this.endDrag(false);
    if (!d) return;
    this.restoreSprites(d);
    this.drawSelection();
    const it = this.selectedId ? editTarget(this.mapFurniture(), this.selectedId) : undefined;
    this.cb.onEditSelect?.(it ? { ...it } : null);
  }

  private canPlace(id: string, x: number, y: number) {
    const list = this.mapFurniture();
    const res = applyFurnitureEdit(list, { op: "move", id, x, y }, this.mapId, { occupied: this.occupiedTiles(), newId: () => "tmp" });
    return res.ok;
  }

  private occupiedTiles(): [number, number][] {
    const out: [number, number][] = [];
    for (const a of this.avatars.values()) {
      if (a.mapId !== this.mapId) continue;
      out.push([Math.floor(a.x / TILE), Math.floor(a.y / TILE)]);
    }
    return out;
  }

  private dragIds(it: Furniture): Set<string> {
    const ids = new Set([it.id]);
    if (it.kind === "sofaSet") {
      for (const o of this.mapFurniture()) {
        if (o.kind === "sofa" && o.x >= it.x && o.x < it.x + it.w && o.y >= it.y && o.y < it.y + it.h) ids.add(o.id);
      }
    }
    return ids;
  }

  private captureSprites(it: Furniture) {
    const ids = this.dragIds(it);
    const bases = new Map<Sprite, { x: number; y: number; z: number }>();
    for (const [sp, own] of this.spriteOwner) if (ids.has(own.it.id)) bases.set(sp, { x: sp.x, y: sp.y, z: sp.zIndex });
    return bases;
  }

  private shiftSprites(d: NonNullable<OfficeScene["drag"]>) {
    const from = toScreen(d.ox * TILE, d.oy * TILE);
    const to = toScreen(d.px * TILE, d.py * TILE);
    const dz = (d.px - d.ox + (d.py - d.oy)) * TILE;
    for (const [sp, base] of d.bases) {
      sp.x = base.x + (to.x - from.x);
      sp.y = base.y + (to.y - from.y);
      sp.zIndex = base.z + dz;
    }
  }

  private restoreSprites(d: NonNullable<OfficeScene["drag"]>) {
    for (const [sp, base] of d.bases) {
      sp.x = base.x;
      sp.y = base.y;
      sp.zIndex = base.z;
    }
  }

  /** 화면 좌표 아래의 편집할 수 있는 가구(위에 그려진 것부터, 러그는 마지막에). */
  private pickFurniture(pos: { x: number; y: number }): Furniture | null {
    const list = this.mapFurniture();
    const sprites = [...this.spriteOwner.keys()].sort((a, b) => b.zIndex - a.zIndex);
    let rug: Furniture | null = null;
    for (const sp of sprites) {
      const own = this.spriteOwner.get(sp)!;
      const t = editTarget(list, own.it.id);
      if (!t || !this.hitOpaque(sp, own.canvas, pos)) continue;
      if (t.kind === "rug") {
        rug ??= t;
        continue;
      }
      return t;
    }
    if (rug) return rug;
    // 그림이 아주 작은 가구는 발밑 타일로도 골라요
    const fl = toFloor(pos.x, pos.y);
    const tx = Math.floor(fl.x / TILE);
    const ty = Math.floor(fl.y / TILE);
    const under = list.filter((o) => tx >= o.x && tx < o.x + o.w && ty >= o.y && ty < o.y + o.h).map((o) => editTarget(list, o.id)).filter((o): o is Furniture => !!o);
    return under.find((o) => o.kind !== "rug") ?? under[0] ?? null;
  }

  /** 스프라이트의 그 점이 그림(불투명)인지. 캔버스가 없으면 사각형으로만 봐요. */
  private hitOpaque(sp: Sprite, canvas: HTMLCanvasElement | undefined, pos: { x: number; y: number }) {
    const lx = (pos.x - sp.x) / sp.scale.x + sp.pivot.x;
    const ly = (pos.y - sp.y) / sp.scale.y + sp.pivot.y;
    const w = canvas ? canvas.width : sp.texture.width;
    const h = canvas ? canvas.height : sp.texture.height;
    if (lx < 0 || ly < 0 || lx >= w || ly >= h) return false;
    if (!canvas) return true;
    const ctx = canvas.getContext("2d");
    if (!ctx) return true;
    return ctx.getImageData(Math.floor(lx), Math.floor(ly), 1, 1).data[3] > 24;
  }

  /** 고른 가구: 그림 둘레에 파란 상자(개발자 도구의 요소 강조처럼) + 바닥 마름모 + 살짝 푸른 빛. */
  private drawSelection() {
    const g = this.selGfx;
    if (!g) return;
    g.clear();
    for (const [sp] of this.spriteOwner) if (sp.tint !== 0xffffff) sp.tint = 0xffffff;
    const it = this.selectedId ? this.mapFurniture().find((o) => o.id === this.selectedId) : undefined;
    if (!it || !this.editMode) return;
    const preview = this.drag?.id === it.id ? this.drag : this.pendingPreview?.id === it.id ? this.pendingPreview : null;
    const ox = preview ? preview.px : it.x;
    const oy = preview ? preview.py : it.y;
    const P = (x: number, y: number) => toScreen(x * TILE, y * TILE);
    const c = [P(ox, oy), P(ox + it.w, oy), P(ox + it.w, oy + it.h), P(ox, oy + it.h)];
    g.poly(c.flatMap((p) => [p.x, p.y])).fill({ color: 0x4f8cff, alpha: 0.28 }).stroke({ width: 3, color: 0x2f6bff, alpha: 1 });
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [sp, own] of this.spriteOwner) {
      if (own.it.id !== it.id) continue;
      sp.tint = 0xdde7ff;
      const b = sp.getBounds();
      const lt = this.world.toLocal({ x: b.x, y: b.y });
      const rb = this.world.toLocal({ x: b.x + b.width, y: b.y + b.height });
      x0 = Math.min(x0, lt.x);
      y0 = Math.min(y0, lt.y);
      x1 = Math.max(x1, rb.x);
      y1 = Math.max(y1, rb.y);
    }
    for (const p of c) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
      y0 = Math.min(y0, p.y);
    }
    g.rect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4).stroke({ width: 2, color: 0x2f6bff, alpha: 0.9 });
  }

  // ---------- 매 프레임 ----------
  private tick(dt: number) {
    if (dt > 0.1) dt = 0.1;
    const now = performance.now();
    this.clock += dt;
    if (this.selGfx && this.selectedId) this.selGfx.alpha = 0.7 + 0.3 * Math.sin(this.clock * 5);
    const charAnim = this.qcfg.charAnim && this.motionOk();
    const me = this.me();
    if (me && this.followId) this.steerFollow(me);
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
      const sitting = !walking && !!seatAt(a.x, a.y, a.mapId);
      if (sitting) {
        // 앉아 있으면 의자가 보는 쪽(책상·테이블)을 봐요
        const sf = seatFacingAt(a.x, a.y, a.mapId);
        if (sf) a.dir = FACING_DIR[sf];
      }
      const row = DIR_ROWS.indexOf(a.dir);
      const rowFrames = a.frames[row] ?? a.frames[0];
      const hasSit = rowFrames.length > SIT_FRAME;
      const ride = !sitting && a.ride ? a.ride : null;
      const spec = ride ? RIDES[ride] : null;
      let frame = 0;
      if ((sitting || spec?.seated) && hasSit) frame = SIT_FRAME;
      else if (ride === "board") frame = walking ? (Math.floor(a.animT * RIDES.board.anim) % 2 ? 1 : 0) : 0;
      else if (ride === "inline") frame = walking ? (Math.floor(a.animT * RIDES.inline.anim) % 2 ? 2 : 1) : 0;
      else if (walking) frame = WALK_CYCLE[Math.floor(a.animT * 8) % WALK_CYCLE.length];
      a.sprite.texture = rowFrames[Math.min(frame, rowFrames.length - 1)];
      const sp = toScreen(a.x, a.y, sitting ? SIT_LIFT : 0);
      const seatItem = sitting && isTestArt ? this.mapFurniture().find(it => it.seat && Math.floor(a.x / TILE) >= it.x && Math.floor(a.x / TILE) < it.x + it.w && Math.floor(a.y / TILE) >= it.y && Math.floor(a.y / TILE) < it.y + it.h) : undefined;
      const seatArt = seatItem && testSpecs.get(seatItem.id);
      if (seatArt?.sit) {
        sp.x = seatArt.sit[0] * testScale;
        sp.y = seatArt.sit[1] * testScale - 11;
      }
      // 중·상: 서 있을 때 숨쉬기, 걸을 때 위아래 통통 + 좌우 기울기
      let bob = 0;
      let tilt = 0;
      let breathe = 0;
      if (charAnim) {
        if (walking) {
          const cyc = (a.animT * 8) / WALK_CYCLE.length;
          bob = Math.abs(Math.sin(cyc * Math.PI * 2)) * 1.8;
          tilt = Math.sin(cyc * Math.PI * 2) * 0.035;
          if (spec?.seated) {
            bob *= 0.45;
            tilt *= 0.25;
          } else if (ride === "board") bob = Math.abs(Math.sin(a.animT * RIDES.board.anim)) * 2.4;
        } else breathe = Math.sin(this.clock * 2.1 + a.phase);
      }
      const lift = spec ? spec.lift : 0;
      const baseScale = this.avatarScale();
      a.sprite.scale.set(baseScale * (1 - 0.006 * breathe), baseScale * (1 + 0.014 * breathe));
      a.sprite.rotation = tilt;
      a.sprite.x = Math.round(sp.x);
      a.sprite.y = Math.round(sp.y) + 3 - bob - lift;
      if (a.shadow) {
        const k = 1 - bob * 0.04;
        a.shadow.x = a.sprite.x;
        a.shadow.y = Math.round(sp.y) + 4;
        const shadowW = sitting ? 0.42 : ride === "cybertruck" ? 1.2 : ride === "motorcycle" || ride === "bicycle" || ride === "ebike" ? 0.95 : ride ? 0.75 : 0.62;
        a.shadow.scale.set(shadowW * k, (sitting ? 0.42 : 0.62) * k);
        a.shadow.alpha = sitting ? 0.6 : 0.95;
      }
      // 푸드트럭 안에서는 바닥(뒤 층)과 문틀·지붕(앞 층) 사이에 둬서, 문 안으로 보이게 해요.
      const truck = interiorFoodTruck(Math.floor(a.x / TILE), Math.floor(a.y / TILE), a.mapId);
      if (truck) {
        const cz = depthOf((truck.x + truck.w / 2) * TILE, (truck.y + truck.h / 2) * TILE);
        const natural = depthOf(a.x, a.y);
        a.sprite.zIndex = Math.min(Math.max(natural, cz - TILE + 1), cz - 1);
      } else a.sprite.zIndex = seatArt?.sz !== undefined ? seatArt.sz : depthOf(a.x, a.y);
      this.layoutRide(a, Math.round(sp.x), Math.round(sp.y) + 3, !!ride, walking);
      a.overlay.x = Math.round(sp.x);
      a.overlay.y = Math.round(sp.y) - lift;
      if (a.heldNode) this.layoutHeld(a);

      if (a.timer || a.timerSecs >= 0) this.refreshTimer(a, now);

      // 머리 위 세로 배치: 머리 → 이름표(상태 배지) → 말풍선 → 이모트 (겹치지 않게 아래부터 쌓아요)
      let y = -this.avatarFrameH() * baseScale + 2;
      a.nameRow.y = y - 13;
      y -= 24;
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
    this.tickEnv(dt);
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

  /** 환경 애니메이션(조명 일렁임, 모니터 깜빡임, 먼지, 식물 흔들림). 상 품질에서만, 움직임 줄이기면 멈춰요. */
  private tickEnv(dt: number) {
    // 고급 효과 업데이트 (상 품질)
    if (this.highFx) {
      updateHighFx(this.highFx, dt, this.motionOk());
    }
    if (!this.qcfg.lighting) return;
    const t = this.clock;
    if (!this.qcfg.envAnim || !this.motionOk()) {
      // 정적: 알파를 기본값으로 둬요(움직임 줄이기에서 상 → 멈춘 장면)
      if (this.dust.length) for (const d of this.dust) d.sprite.alpha = 0;
      for (const p of this.plants) p.sprite.skew.x = 0;
      for (const m of this.monitorGlows) m.sprite.alpha = 0.3;
      if (this.shaftsSprite) this.shaftsSprite.alpha = this.qcfg.detail >= 2 ? 0.62 : 0.7;
      if (this.glowSprite) this.glowSprite.alpha = 1;
      return;
    }
    if (this.shaftsSprite) {
      const base = this.qcfg.detail >= 2 ? 0.55 : 0.85;
      this.shaftsSprite.alpha = base + 0.08 * Math.sin(t * 0.5) + 0.03 * Math.sin(t * 1.9);
    }
    if (this.glowSprite) this.glowSprite.alpha = 0.93 + 0.05 * Math.sin(t * 1.6) + 0.025 * Math.sin(t * 7.3);
    for (const m of this.monitorGlows) {
      const flick = Math.sin(t * 23 + m.phase * 9) > 0.96 ? -0.2 : 0; // 가끔 깜빡
      m.sprite.alpha = 0.3 + 0.08 * Math.sin(t * 2.3 + m.phase) + 0.03 * Math.sin(t * 11 + m.phase) + flick * 0.7;
    }
    for (const p of this.plants) p.sprite.skew.x = Math.sin(t * 1.3 + p.phase) * 0.03 + Math.sin(t * 0.43 + p.phase * 2) * 0.012;
    if (this.dust.length) {
      const geo = shaftGeometry();
      for (const d of this.dust) {
        d.t += d.vt * dt;
        d.s += d.vs * dt + Math.sin(t * 0.7 + d.phase) * 0.0025;
        d.z += Math.sin(t * 0.5 + d.phase) * 0.12;
        if (d.t > 1 || d.s < 0 || d.s > 1) {
          d.t = 0.02 + Math.random() * 0.1;
          d.s = Math.random();
          d.z = 8 + Math.random() * 56;
        }
        const q = geo[d.win].at(d.t, d.s);
        const p = toScreen(q.a * TILE, q.b * TILE, d.z);
        d.sprite.x = p.x;
        d.sprite.y = p.y;
        const fade = Math.min(1, d.t * 8) * Math.min(1, (1 - d.t) * 3) * Math.min(1, d.s * 8, (1 - d.s) * 8);
        d.sprite.alpha = Math.max(0, fade * (0.55 + 0.4 * Math.sin(t * 2.2 + d.phase)));
        d.sprite.scale.set(0.35 + 0.25 * Math.sin(d.phase * 3));
      }
    }
  }

  private stepMe(me: Avatar, dt: number, now: number) {
    const x0 = me.x;
    const y0 = me.y;
    let vx = 0;
    let vy = 0;
    const k = this.keys;
    if (k.size > 0 || this.joy.sx !== 0 || this.joy.sy !== 0) this.pendingUse = null;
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
      if (d < SPEED * this.speedMult * dt + 0.5) {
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
      const step = SPEED * this.speedMult * dt;
      const sx = (vx / len) * step;
      const sy = (vy / len) * step;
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
      if (walkable(me.x + sx, me.y, 0, this.mapId)) me.x += sx;
      if (walkable(me.x, me.y + sy, 0, this.mapId)) me.y += sy;
      me.dir = isoDir(vx, vy, me.dir);
    }
    me.moving = moving;
    this.confirmPendingUse(me, moving, x0, y0);

    // 자리 앉기 → 상태 자동 변경 (멈췄을 때 의자/소파 타일 위면 앉은 걸로 봐요)
    if (!moving) {
      const seat = seatAt(me.x, me.y, this.mapId);
      const seatKey = seat ? `${Math.floor(me.x / TILE)},${Math.floor(me.y / TILE)}` : "";
      if (seat && seatKey !== this.lastSeatKey) {
        const sf = seatFacingAt(me.x, me.y, this.mapId);
        me.dir = FACING_DIR[sf ?? "N"];
        this.cb.onSeat(seat);
      }
      if (!seat && this.lastSeatKind) this.cb.onLeaveSeat?.(this.lastSeatKind);
      this.lastSeatKey = seatKey;
      this.lastSeatKind = seat ?? null;

      // 포탈 위에 서 있으면 자동 워프
      const tx = Math.floor(me.x / TILE);
      const ty = Math.floor(me.y / TILE);
      const portal = portalAt(tx, ty, this.mapId);
      const portalKey = portal ? `${portal.id}` : "";
      if (portal?.portalTo && portalKey !== this.lastPortalKey) {
        this.lastPortalKey = portalKey;
        this.cb.onWarp(portal.portalTo);
      } else if (!portal) {
        this.lastPortalKey = "";
      }
    } else {
      this.lastPortalKey = "";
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
