// 상(high) 품질 전용 고급 효과: PBR 조명, 블룸, 필름 그레인, 색상 그레이딩, 반사, 볼류메트릭, AO
// 모든 효과는 lazy하게 로드되고 품질 전환 시 완전히 해제돼요.
import { Container, Graphics, Sprite, Texture, CanvasSource, BlurFilter } from "pixi.js";
import { VIEW_H, VIEW_W, ROOM, toScreen } from "./iso";
import { TILE, FURNITURE } from "../shared/map";
import { shaftGeometry } from "./artfx";

/** 고급 효과 텍스처를 한 번만 만들어 돌려줘요. 효과 해제 시 직접 destroy 해야 해요. */
function ownTex(canvas: HTMLCanvasElement): Texture {
  return new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }) });
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return { c, ctx: c.getContext("2d")! };
}

// ===== 절차적 텍스처: 나무결, 천, 식물 =====

/** 고해상도 나무결 텍스처 (바닥·가구용) - 옹이(노이즈) 제거됨 */
export function proceduralWoodCanvas(w = 128, h = 128): HTMLCanvasElement {
  const { c, ctx } = canvas(w, h);
  const base = ctx.createLinearGradient(0, 0, w, 0);
  base.addColorStop(0, "#d9a46c");
  base.addColorStop(0.3, "#c89a62");
  base.addColorStop(0.6, "#dab07a");
  base.addColorStop(1, "#c99a62");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 20; i++) {
    const y = (i * h) / 20 + ((Math.sin(i * 2.3) + 1) * 2);
    ctx.strokeStyle = `rgba(140, 90, 50, ${0.1 + Math.random() * 0.08})`;
    ctx.lineWidth = 0.5 + Math.random() * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x < w; x += 8) {
      ctx.lineTo(x, y + Math.sin(x * 0.1 + i) * 1.5);
    }
    ctx.stroke();
  }
  return c;
}

/** 고해상도 천/패브릭 텍스처 (소파·러그용) */
export function proceduralFabricCanvas(w = 128, h = 128, hue = 330): HTMLCanvasElement {
  const { c, ctx } = canvas(w, h);
  const baseColor = `hsl(${hue}, 70%, 75%)`;
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    ctx.strokeStyle = `hsla(${hue}, 60%, ${65 + (y % 4) * 2}%, 0.3)`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let x = 0; x < w; x += 3) {
    ctx.strokeStyle = `hsla(${hue}, 50%, ${70 + (x % 6)}%, 0.15)`;
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  return c;
}

/** 고해상도 식물/잎 텍스처 */
export function proceduralLeafCanvas(w = 64, h = 64): HTMLCanvasElement {
  const { c, ctx } = canvas(w, h);
  ctx.fillStyle = "#5dbb63";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 12; i++) {
    const cx = Math.random() * w;
    const cy = Math.random() * h;
    const r = 8 + Math.random() * 12;
    const green = 100 + Math.floor(Math.random() * 80);
    ctx.fillStyle = `rgb(60, ${green}, 70)`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.6, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(40, ${green - 30}, 50, 0.5)`;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.8, cy);
    ctx.lineTo(cx + r * 0.8, cy);
    ctx.stroke();
  }
  return c;
}

// ===== 블룸 효과 =====

export interface BloomLayer {
  container: Container;
  sprite: Sprite;
  blurFilter: BlurFilter;
}

export function createBloomLayer(): BloomLayer {
  const container = new Container();
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  ctx.fillStyle = "rgba(0,0,0,0)";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sprite = new Sprite(ownTex(c));
  sprite.alpha = 0.4;
  sprite.blendMode = "add";
  const blurFilter = new BlurFilter({ strength: 8, quality: 4 });
  sprite.filters = [blurFilter];
  container.addChild(sprite);
  return { container, sprite, blurFilter };
}

/** 블룸 소스 텍스처: 밝은 영역(창가, 램프, 모니터) */
export function bloomSourceCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  for (const f of FURNITURE.filter((x) => x.kind === "window")) {
    const p = toScreen((f.x + f.w / 2) * TILE, ROOM.v0 * TILE, 62);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 120);
    g.addColorStop(0, "rgba(255, 250, 230, 0.6)");
    g.addColorStop(0.5, "rgba(255, 240, 200, 0.2)");
    g.addColorStop(1, "rgba(255, 240, 200, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(p.x - 120, p.y - 120, 240, 240);
  }
  return c;
}

// ===== 필름 그레인 (제거됨 - 노이즈로 인해 비활성화) =====
// 사용자 피드백: 그레인이 가짜처럼 보여서 제거함

export function filmGrainCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W / 2, VIEW_H / 2);
  ctx.clearRect(0, 0, c.width, c.height);
  return c;
}

// ===== 색상 그레이딩 LUT (따뜻한 톤) =====

export function colorGradingCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  // 상 전용 그레이딩(중 artfx grade와 이중 적용하지 않아요). 조금 더 따뜻하고 선명하게.
  const warm = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  warm.addColorStop(0, "rgba(255, 210, 150, 0.14)");
  warm.addColorStop(0.4, "rgba(255, 200, 160, 0.05)");
  warm.addColorStop(1, "rgba(100, 120, 200, 0.1)");
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.28, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.92);
  vig.addColorStop(0, "rgba(0, 0, 0, 0)");
  vig.addColorStop(1, "rgba(45, 18, 40, 0.22)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  return c;
}

// ===== 반사 바닥 =====

export function floorReflectionCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  const { u0, v0, u1, v1 } = ROOM;
  ctx.save();
  ctx.beginPath();
  const pts = [toScreen(u0 * TILE, v0 * TILE), toScreen(u1 * TILE, v0 * TILE), toScreen(u1 * TILE, v1 * TILE), toScreen(u0 * TILE, v1 * TILE)];
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, "rgba(255, 255, 255, 0.08)");
  g.addColorStop(0.5, "rgba(255, 255, 255, 0.04)");
  g.addColorStop(1, "rgba(255, 255, 255, 0.12)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
  return c;
}

// ===== 볼류메트릭 광선 (창가에서 뻗어나오는 입체 빛) =====

export function volumetricRaysCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  ctx.save();
  const { u0, v0, u1, v1 } = ROOM;
  ctx.beginPath();
  const pts = [toScreen(u0 * TILE, v0 * TILE), toScreen(u1 * TILE, v0 * TILE), toScreen(u1 * TILE, v1 * TILE), toScreen(u0 * TILE, v1 * TILE)];
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.clip();

  // 중 품질 빛줄기와 같은 사다리꼴을 쓰되, 더 밝고 부드럽게 겹쳐 볼류메트릭처럼 보이게 해요.
  // (예전 방사형 점들은 중간에 끊긴 덩어리로 보였어요.)
  for (const geo of shaftGeometry()) {
    const cols: [number, number][] = [
      [0.02, 0.48],
      [0.52, 0.98],
    ];
    for (const [s0, s1] of cols) {
      const poly = [geo.at(0, s0), geo.at(0, s1), geo.at(1, s1), geo.at(1, s0)].map((q) =>
        toScreen(q.a * TILE, q.b * TILE),
      );
      const g0 = toScreen(geo.at(0, (s0 + s1) / 2).a * TILE, geo.at(0, (s0 + s1) / 2).b * TILE);
      const g1 = toScreen(geo.at(1, (s0 + s1) / 2).a * TILE, geo.at(1, (s0 + s1) / 2).b * TILE);
      const grad = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
      grad.addColorStop(0, "rgba(255, 250, 220, 0.55)");
      grad.addColorStop(0.45, "rgba(255, 245, 210, 0.28)");
      grad.addColorStop(1, "rgba(255, 245, 200, 0)");
      ctx.beginPath();
      poly.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // 가운데 코어 하이라이트(끊김 없이 한 줄)
      const core = [geo.at(0, s0 + 0.12), geo.at(0, s1 - 0.12), geo.at(0.85, s1 - 0.12), geo.at(0.85, s0 + 0.12)].map((q) =>
        toScreen(q.a * TILE, q.b * TILE),
      );
      const cg = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
      cg.addColorStop(0, "rgba(255, 255, 245, 0.42)");
      cg.addColorStop(1, "rgba(255, 255, 245, 0)");
      ctx.beginPath();
      core.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.fillStyle = cg;
      ctx.fill();
    }
  }
  ctx.restore();
  return c;
}

// ===== Ambient Occlusion (모서리·틈 어둡게) =====

export function ambientOcclusionCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  for (const f of FURNITURE) {
    if (!f.solid) continue;
    const pts = [
      toScreen(f.x * TILE, f.y * TILE),
      toScreen((f.x + f.w) * TILE, f.y * TILE),
      toScreen((f.x + f.w) * TILE, (f.y + f.h) * TILE),
      toScreen(f.x * TILE, (f.y + f.h) * TILE),
    ];
    const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
    const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
    const g = ctx.createRadialGradient(cx, cy + 10, 0, cx, cy + 10, 40);
    g.addColorStop(0, "rgba(40, 20, 30, 0.2)");
    g.addColorStop(0.6, "rgba(40, 20, 30, 0.08)");
    g.addColorStop(1, "rgba(40, 20, 30, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 50, cy - 30, 100, 80);
  }
  const { u0, v0 } = ROOM;
  const wallR = toScreen(u0 * TILE, v0 * TILE);
  const gradL = ctx.createLinearGradient(wallR.x, wallR.y, wallR.x + 60, wallR.y + 30);
  gradL.addColorStop(0, "rgba(60, 30, 40, 0.15)");
  gradL.addColorStop(1, "rgba(60, 30, 40, 0)");
  ctx.fillStyle = gradL;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  return c;
}

// ===== 동적 조명: 실시간으로 움직이는 광원 효과 =====

export interface DynamicLight {
  x: number;
  y: number;
  radius: number;
  color: string;
  intensity: number;
  sprite: Graphics;
  phase: number;
}

export function createDynamicLights(): DynamicLight[] {
  const lights: DynamicLight[] = [];
  for (const f of FURNITURE.filter((x) => x.kind === "window")) {
    const p = toScreen((f.x + f.w / 2) * TILE, ROOM.v0 * TILE, 62);
    const g = new Graphics();
    g.circle(0, 0, 100);
    g.fill({ color: 0xfffae0, alpha: 0.15 });
    g.x = p.x;
    g.y = p.y;
    g.blendMode = "add";
    lights.push({ x: p.x, y: p.y, radius: 100, color: "#fffae0", intensity: 0.15, sprite: g, phase: Math.random() * Math.PI * 2 });
  }
  return lights;
}

export function updateDynamicLights(lights: DynamicLight[], time: number, motionOk: boolean) {
  if (!motionOk) {
    for (const l of lights) {
      l.sprite.alpha = l.intensity;
      l.sprite.scale.set(1);
    }
    return;
  }
  for (const l of lights) {
    const pulse = 0.9 + 0.1 * Math.sin(time * 0.8 + l.phase) + 0.05 * Math.sin(time * 2.3 + l.phase * 2);
    l.sprite.alpha = l.intensity * pulse;
    l.sprite.scale.set(0.95 + 0.1 * Math.sin(time * 0.5 + l.phase));
  }
}

// ===== 피사계 심도 (Depth of Field) =====

export function createDofLayer(): { container: Container; blur: BlurFilter } {
  const container = new Container();
  const { c, ctx } = canvas(VIEW_W, VIEW_H);
  const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.2, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.7);
  g.addColorStop(0, "rgba(0, 0, 0, 0)");
  g.addColorStop(1, "rgba(0, 0, 0, 0.03)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const sprite = new Sprite(ownTex(c));
  const blur = new BlurFilter({ strength: 1.5, quality: 2 });
  sprite.filters = [blur];
  container.addChild(sprite);
  return { container, blur };
}

// ===== 고급 캐릭터 셰이딩: 노멀맵 스타일 조명 효과 =====

export function characterShadingCanvas(): HTMLCanvasElement {
  const { c, ctx } = canvas(64, 64);
  const g = ctx.createLinearGradient(0, 0, 64, 64);
  g.addColorStop(0, "rgba(255, 255, 255, 0.2)");
  g.addColorStop(0.5, "rgba(255, 255, 255, 0)");
  g.addColorStop(1, "rgba(0, 0, 0, 0.15)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return c;
}

// ===== 고급 효과 관리자 =====

export interface HighFxState {
  bloomLayer: BloomLayer | null;
  bloomTex: Texture | null;
  grainSprite: Sprite | null;
  grainTex: Texture | null;
  gradingSprite: Sprite | null;
  gradingTex: Texture | null;
  reflectSprite: Sprite | null;
  reflectTex: Texture | null;
  volumetricSprite: Sprite | null;
  volumetricTex: Texture | null;
  aoSprite: Sprite | null;
  aoTex: Texture | null;
  dynamicLights: DynamicLight[];
  dofLayer: { container: Container; blur: BlurFilter } | null;
  proceduralTextures: Texture[];
  clock: number;
}

export function createHighFxState(): HighFxState {
  return {
    bloomLayer: null, bloomTex: null,
    grainSprite: null, grainTex: null,
    gradingSprite: null, gradingTex: null,
    reflectSprite: null, reflectTex: null,
    volumetricSprite: null, volumetricTex: null,
    aoSprite: null, aoTex: null,
    dynamicLights: [],
    dofLayer: null,
    proceduralTextures: [],
    clock: 0,
  };
}

export function buildHighFx(state: HighFxState, lightLayer: Container, worldLayer: Container): void {
  state.bloomTex = ownTex(bloomSourceCanvas());
  state.bloomLayer = createBloomLayer();
  state.bloomLayer.sprite.texture = state.bloomTex;
  lightLayer.addChild(state.bloomLayer.container);
  
  state.reflectTex = ownTex(floorReflectionCanvas());
  state.reflectSprite = new Sprite(state.reflectTex);
  state.reflectSprite.blendMode = "add";
  state.reflectSprite.alpha = 0.4;
  worldLayer.addChildAt(state.reflectSprite, 0);
  
  state.volumetricTex = ownTex(volumetricRaysCanvas());
  state.volumetricSprite = new Sprite(state.volumetricTex);
  state.volumetricSprite.blendMode = "add";
  state.volumetricSprite.alpha = 0.95;
  lightLayer.addChild(state.volumetricSprite);
  
  state.aoTex = ownTex(ambientOcclusionCanvas());
  state.aoSprite = new Sprite(state.aoTex);
  state.aoSprite.blendMode = "multiply";
  state.aoSprite.alpha = 0.6;
  worldLayer.addChild(state.aoSprite);
  
  state.dynamicLights = createDynamicLights();
  for (const l of state.dynamicLights) {
    lightLayer.addChild(l.sprite);
  }
  
  state.grainTex = ownTex(filmGrainCanvas());
  state.grainSprite = new Sprite(state.grainTex);
  state.grainSprite.scale.set(2);
  state.grainSprite.blendMode = "normal";
  state.grainSprite.alpha = 0; // 그레인 비활성화 - 노이즈 제거
  state.grainSprite.visible = false;
  lightLayer.addChild(state.grainSprite);
  
  state.gradingTex = ownTex(colorGradingCanvas());
  state.gradingSprite = new Sprite(state.gradingTex);
  state.gradingSprite.blendMode = "normal";
  state.gradingSprite.alpha = 1;
  lightLayer.addChild(state.gradingSprite);
  
  state.dofLayer = createDofLayer();
  lightLayer.addChild(state.dofLayer.container);
}

export function updateHighFx(state: HighFxState, dt: number, motionOk: boolean): void {
  state.clock += dt;
  const t = state.clock;
  
  if (state.grainSprite && motionOk) {
    state.grainSprite.x = Math.sin(t * 100) * 2;
    state.grainSprite.y = Math.cos(t * 100) * 2;
  }
  
  if (state.volumetricSprite && motionOk) {
    state.volumetricSprite.alpha = 0.88 + 0.1 * Math.sin(t * 0.3) + 0.05 * Math.sin(t * 1.1);
  }
  
  if (state.bloomLayer && motionOk) {
    state.bloomLayer.sprite.alpha = 0.35 + 0.08 * Math.sin(t * 0.5);
  }
  
  if (state.reflectSprite && motionOk) {
    state.reflectSprite.alpha = 0.35 + 0.08 * Math.sin(t * 0.7 + 0.5);
  }
  
  updateDynamicLights(state.dynamicLights, t, motionOk);
}

export function teardownHighFx(state: HighFxState): void {
  state.bloomLayer?.container.destroy({ children: true });
  state.bloomTex?.destroy(true);
  state.grainSprite?.destroy();
  state.grainTex?.destroy(true);
  state.gradingSprite?.destroy();
  state.gradingTex?.destroy(true);
  state.reflectSprite?.destroy();
  state.reflectTex?.destroy(true);
  state.volumetricSprite?.destroy();
  state.volumetricTex?.destroy(true);
  state.aoSprite?.destroy();
  state.aoTex?.destroy(true);
  for (const l of state.dynamicLights) l.sprite.destroy();
  state.dofLayer?.container.destroy({ children: true });
  for (const t of state.proceduralTextures) t.destroy(true);
  
  state.bloomLayer = null;
  state.bloomTex = null;
  state.grainSprite = null;
  state.grainTex = null;
  state.gradingSprite = null;
  state.gradingTex = null;
  state.reflectSprite = null;
  state.reflectTex = null;
  state.volumetricSprite = null;
  state.volumetricTex = null;
  state.aoSprite = null;
  state.aoTex = null;
  state.dynamicLights = [];
  state.dofLayer = null;
  state.proceduralTextures = [];
}
