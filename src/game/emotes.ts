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

const MAPS: Record<Exclude<Emote, "clap">, string[]> = {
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
  anger: [
    "..kkkkkkk..",
    ".krrrrrrrk.",
    "krkyk.kykrk",
    "krrkskskrrk",
    "krrrrrrrrrk",
    "krrwkkkrrrk",
    ".krrrrrrrk.",
    "..krrrrrk..",
    "...kkkkk...",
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
