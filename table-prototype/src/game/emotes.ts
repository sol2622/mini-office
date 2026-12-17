// 이모트 아이콘(픽셀맵). 글자 하나 = 2px 한 칸.
import type { Emote } from "../shared/protocol";

const PALETTE: Record<string, string> = {
  k: "#2a1f2e",
  r: "#ff4f6d",
  p: "#ff9ec4",
  w: "#ffffff",
  y: "#ffd25e",
  s: "#f6caa0",
  b: "#7a4a2a",
  g: "#c8c8d0",
};

const MAPS: Record<Exclude<Emote, "clap" | "anger" | "swear">, string[]> = {
  heart: [
    "..kk...kk..",
    ".krrk.krrk.",
    "krwrrkrrrrk",
    "krrrrrrrrrk",
    "krrrrrrrrrk",
    ".krrrrrrrk.",
    "..krrrrrk..",
    "...krrrk...",
    "....krk....",
    ".....k.....",
  ],
  wave: [
    ".y.kk.kk...",
    "y.ksskssk..",
    "..ksskssk.k",
    "kkksskssksk",
    "ksksssssssk",
    "ksssssssssk",
    "kssssssssk.",
    ".ksssssssk.",
    "..ksssssk..",
    "...kkkkk..y",
  ],
  coffee: [
    "...g.g.g...",
    "..g.g.g....",
    "...........",
    ".kkkkkkkk..",
    ".kwwwwwwkkk",
    ".kwbbbbwk.k",
    ".kwwwwwwk.k",
    ".kwwwwwwkkk",
    "..kwwwwk...",
    "...kkkk....",
  ],
};

// ---------- 박수: 두 손바닥이 마주치는 모양(벡터로 그려요) ----------
const CLAP_RES = 3; // 선명하게 3배로 그리고 스프라이트에서 줄여요
/** 박수 그림 논리 크기(px). 다른 이모트(22x20)와 비슷하게 보여요. */
export const CLAP_W = 26;
export const CLAP_H = 24;
const INK = "#2a1f2e";
const SKIN = "#f6caa0";
const SKIN_D = "#e3a97a";

/** 손 하나: 손목이 아래, 손가락이 위. 손바닥이 +x(오른쪽)를 봐요. */
function hand(ctx: CanvasRenderingContext2D) {
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = INK;
  // 소매
  ctx.fillStyle = "#ff9ec4";
  ctx.beginPath();
  ctx.roundRect(-4.5, 5.5, 8, 4, 1.5);
  ctx.fill();
  ctx.stroke();
  // 엄지(손등 쪽 뒤로 살짝)
  ctx.fillStyle = SKIN_D;
  ctx.beginPath();
  ctx.ellipse(-3.6, -0.5, 2, 3.2, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 손바닥 + 손가락 덩어리
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.roundRect(-3.2, -9.5, 6.4, 15.5, [3.2, 3.2, 2, 2]);
  ctx.fill();
  ctx.stroke();
  // 손가락 사이 선
  ctx.strokeStyle = SKIN_D;
  ctx.lineWidth = 0.8;
  for (const y of [-6.5, -4.3, -2.1]) {
    ctx.beginPath();
    ctx.moveTo(1.2, y);
    ctx.lineTo(3.2, y);
    ctx.stroke();
  }
}

function clapFrame(gap: number, tilt: number, burst: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = CLAP_W * CLAP_RES;
  c.height = CLAP_H * CLAP_RES;
  const ctx = c.getContext("2d")!;
  ctx.scale(CLAP_RES, CLAP_RES);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const cx = CLAP_W / 2;
  const cy = CLAP_H - 9.5;
  // 왼손(손바닥이 오른쪽) / 오른손(좌우 반전)
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + side * (gap + 3.2), cy);
    ctx.scale(-side, 1);
    ctx.rotate(tilt);
    hand(ctx);
    ctx.restore();
  }
  if (burst) {
    // 짝! 작은 충격선
    ctx.lineWidth = 1.8;
    for (const [dx, dy, l] of [
      [0, -1, 3.6],
      [-0.75, -0.65, 3.2],
      [0.75, -0.65, 3.2],
      [-1, 0.15, 2.8],
      [1, 0.15, 2.8],
    ]) {
      const sx = cx + dx * 5.2;
      const sy = cy - 9.5 + dy * 5.2;
      ctx.strokeStyle = "#ff8a00";
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx * l, sy + dy * l);
      ctx.stroke();
    }
  }
  return c;
}

// ---------- 분노: 노란 얼굴에 찌푸린 눈썹과 입 (😠) ----------
const ANGER_RES = 3;
export const ANGER_W = 28;
export const ANGER_H = 28;
export const ANGER_SCALE = 1.7 / ANGER_RES;

function angerCanvas(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ANGER_W * ANGER_RES;
  c.height = ANGER_H * ANGER_RES;
  const ctx = c.getContext("2d")!;
  ctx.scale(ANGER_RES, ANGER_RES);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(14, 14.2, 12.2, 0, Math.PI * 2);
  ctx.fillStyle = "#ffcc4d";
  ctx.fill();
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 눈썹: 바깥은 높고 콧등 쪽은 낮아요
  ctx.fillStyle = "#6a3d16";
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(14 + side * 5.1, 10.6);
    ctx.rotate(side * -0.55);
    ctx.beginPath();
    ctx.roundRect(-4.8, -1.35, 9.6, 2.7, 1.3);
    ctx.fill();
    ctx.restore();
  }
  // 눈
  ctx.fillStyle = "#fff";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1;
  for (const x of [9.2, 18.8]) {
    ctx.beginPath();
    ctx.ellipse(x, 14.6, 2.35, 2.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(x, 15.1, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
  }
  // 찡그린 입
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(14, 21.6, 4.1, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  return c;
}

let angerCache: HTMLCanvasElement | null = null;
export function angerFrame(): HTMLCanvasElement {
  if (!angerCache) angerCache = angerCanvas();
  return angerCache;
}

// ---------- 비속어: 검열 문구 두 개 중 하나 ----------
const SWEAR_RES = 2;
export const SWEAR_LINES = ["#%^&$", "ㅅ#%^@"] as const;
export const SWEAR_SCALE = 1 / SWEAR_RES;

/** 글꼴 없이 검열 기호를 그려요. ㅅ 도 두 획으로 그려서 어디서나 같은 모양이에요. */
function swearGlyph(ctx: CanvasRenderingContext2D, ch: string) {
  ctx.beginPath();
  if (ch === "#") {
    ctx.moveTo(2.2, 1);
    ctx.lineTo(2.2, 12);
    ctx.moveTo(7.4, 1);
    ctx.lineTo(7.4, 12);
    ctx.moveTo(0.4, 4);
    ctx.lineTo(9.2, 4);
    ctx.moveTo(0.4, 8.4);
    ctx.lineTo(9.2, 8.4);
  } else if (ch === "%") {
    ctx.arc(2.5, 2.8, 1.7, 0, Math.PI * 2);
    ctx.moveTo(8.4, 1.2);
    ctx.lineTo(1.2, 11.6);
    ctx.moveTo(8.2, 9.6);
    ctx.arc(6.8, 9.8, 1.7, 0, Math.PI * 2);
  } else if (ch === "^") {
    ctx.moveTo(1, 10);
    ctx.lineTo(4.8, 1.4);
    ctx.lineTo(8.6, 10);
  } else if (ch === "&") {
    ctx.moveTo(6.4, 2.6);
    ctx.bezierCurveTo(6.4, 0.4, 1.8, 0.5, 2.2, 3.4);
    ctx.bezierCurveTo(2.6, 5.8, 6.2, 6.2, 7.8, 8.6);
    ctx.bezierCurveTo(9.2, 10.6, 7.4, 12.6, 4.8, 12.2);
    ctx.bezierCurveTo(2.2, 11.8, 1.2, 9.6, 2.8, 8.2);
    ctx.moveTo(1.6, 5.6);
    ctx.lineTo(8.2, 12.4);
  } else if (ch === "$") {
    ctx.moveTo(7.2, 2.4);
    ctx.bezierCurveTo(1, 2.2, 1, 6.2, 4.8, 6.4);
    ctx.bezierCurveTo(8.8, 6.6, 8.8, 10.6, 2.2, 10.6);
    ctx.moveTo(4.8, 0.4);
    ctx.lineTo(4.8, 12.4);
  } else if (ch === "@") {
    ctx.font = "800 16px sans-serif";
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("@", 5, 7);
    return;
  } else if (ch === "ㅅ") {
    ctx.font = "800 16px \"Malgun Gothic\", \"Apple SD Gothic Neo\", \"Noto Sans KR\", \"Noto Sans CJK KR\", \"WenQuanYi Micro Hei\", sans-serif";
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ㅅ", 5, 7);
    return;
  }
  ctx.stroke();
}

function swearCanvas(line: string): HTMLCanvasElement {
  const cell = 14;
  const chars = [...line];
  const w = chars.length * cell + 12;
  const h = 26;
  const c = document.createElement("canvas");
  c.width = w * SWEAR_RES;
  c.height = h * SWEAR_RES;
  const ctx = c.getContext("2d")!;
  ctx.scale(SWEAR_RES, SWEAR_RES);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.roundRect(1.2, 1.2, w - 2.4, h - 2.4, 9);
  ctx.fillStyle = "#fffdfb";
  ctx.fill();
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = "#d94a4a";
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.7;
  chars.forEach((ch, i) => {
    ctx.save();
    ctx.translate(7 + i * cell, 5);
    swearGlyph(ctx, ch);
    ctx.restore();
  });
  return c;
}

let swearCache: HTMLCanvasElement[] | null = null;
export function swearFrames(): HTMLCanvasElement[] {
  if (!swearCache) swearCache = SWEAR_LINES.map((line) => swearCanvas(line));
  return swearCache;
}

let clapCache: HTMLCanvasElement[] | null = null;
/** 박수 애니메이션 프레임: [손 벌림, 손 닿음 + 충격선] */
export function clapFrames(): HTMLCanvasElement[] {
  if (!clapCache) clapCache = [clapFrame(5, 0.42, false), clapFrame(0, 0.12, true)];
  return clapCache;
}
/** 박수 프레임 순서(초 단위): 벌림 → 짝 → 벌림 → 짝 … */
export const CLAP_FRAME_SEC = 0.14;
export const CLAP_SCALE = 1.6 / CLAP_RES;

const cache = new Map<Emote, HTMLCanvasElement>();
export function emoteCanvas(e: Emote): HTMLCanvasElement {
  if (e === "clap") return clapFrames()[0];
  if (e === "anger") return angerFrame();
  if (e === "swear") return swearFrames()[0];
  const hit = cache.get(e);
  if (hit) return hit;
  const map = MAPS[e];
  const c = document.createElement("canvas");
  c.width = map[0].length * 2;
  c.height = map.length * 2;
  const ctx = c.getContext("2d")!;
  map.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ".") return;
      ctx.fillStyle = PALETTE[ch];
      ctx.fillRect(x * 2, y * 2, 2, 2);
    }),
  );
  cache.set(e, c);
  return c;
}
