// 상(high) 품질용 심즈 느낌 미니미: 더 큰 프레임, 부드러운 음영, 둥근 실루엣.
// 시트 레이아웃은 기본 시트와 같아요(3프레임 × 4방향). 하·중은 avatar/draw.ts를 써요.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAMES, WALK_CYCLE, shade } from "./draw";

export const FRAME_W_HQ = 48;
export const FRAME_H_HQ = 64;
export { WALK_CYCLE };

const OUTLINE = "rgba(42, 31, 46, 0.85)";
const DARK = "#2b2b3a";
const ACCENT = "#ff6f91";

type Ctx = CanvasRenderingContext2D;

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function ellipse(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function softStroke(ctx: Ctx) {
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
}

/** back=false: SW 앞모습, back=true: NE 뒷모습 */
function drawSimsFront(ctx: Ctx, ox: number, oy: number, a: AvatarConfig, frame: number, back: boolean) {
  const skin = SKIN_TONES[a.skin];
  const skinD = shade(skin, -0.12);
  const skinL = shade(skin, 0.18);
  const bounce = frame === 0 ? 0 : 1.2;
  const lLift = frame === 1 ? 2 : 0;
  const rLift = frame === 2 ? 2 : 0;
  const faceX = back ? 0 : -1.5;

  ctx.save();
  ctx.translate(ox, oy);

  // 발 그림자
  ctx.fillStyle = "rgba(40, 20, 30, 0.18)";
  ctx.beginPath();
  ctx.ellipse(24, 61, 11, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;

  // 다리
  const leg = (x: number, lift: number) => {
    roundRect(ctx, x, 46 + bounce - lift, 7, 12 - lift * 0.3, 3, legColor);
    if (a.bottom === "shorts" && a.top !== "dress") {
      roundRect(ctx, x - 0.5, 46 + bounce - lift, 8, 5, 2, a.bottomColor);
    }
    const sy = 56 + bounce - lift;
    if (a.shoes === "boots") roundRect(ctx, x - 1, sy - 3, 9, 8, 2.5, a.shoeColor);
    else {
      roundRect(ctx, x - 1.5, sy, 10, 5, 2, a.shoeColor);
      roundRect(ctx, x - 1.5, sy + 2.5, 10, 2.5, 1, shade(a.shoeColor, -0.22));
    }
  };
  leg(15, lLift);
  leg(26, rLift);

  // 하의 / 원피스 치마
  if (a.top === "dress") {
    roundRect(ctx, 13, 40 + bounce, 22, 10, 4, a.topColor);
    roundRect(ctx, 12, 48 + bounce, 24, 4, 2, shade(a.topColor, -0.15));
  } else if (a.bottom === "skirt") {
    roundRect(ctx, 13, 42 + bounce, 22, 8, 4, a.bottomColor);
    roundRect(ctx, 12, 48 + bounce, 24, 3, 2, shade(a.bottomColor, -0.18));
  } else {
    roundRect(ctx, 14, 42 + bounce, 20, 6, 3, a.bottomColor);
    roundRect(ctx, 14, 46 + bounce, 20, 2, 1, shade(a.bottomColor, -0.2));
  }

  // 팔
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, swing: number) => {
    roundRect(ctx, x, 28 + bounce + swing, 6, 14, 3, skin);
    roundRect(ctx, x, 28 + bounce + swing, 6, longSleeve ? 12 : 5, 3, shade(a.topColor, -0.08));
  };
  arm(9, frame === 1 ? -1.5 : frame === 2 ? 1.5 : 0);
  arm(33, frame === 1 ? 1.5 : frame === 2 ? -1.5 : 0);

  // 몸통
  roundRect(ctx, 14, 26 + bounce, 20, 18, 5, a.topColor);
  // 하이라이트
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(16, 28 + bounce, 6, 12);

  if (!back) {
    if (a.top === "tshirt") roundRect(ctx, 20, 26 + bounce, 8, 3, 1.5, skin);
    if (a.top === "hoodie") {
      roundRect(ctx, 14, 26 + bounce, 20, 4, 2, shade(a.topColor, -0.18));
      roundRect(ctx, 19, 30 + bounce, 3, 6, 1, "#ffffff");
      roundRect(ctx, 26, 30 + bounce, 3, 6, 1, "#ffffff");
    }
    if (a.top === "suit") {
      roundRect(ctx, 20, 26 + bounce, 8, 12, 2, "#ffffff");
      roundRect(ctx, 22, 28 + bounce, 4, 10, 1, "#d84a5a");
    }
  } else if (a.top === "hoodie") {
    roundRect(ctx, 16, 26 + bounce, 16, 8, 3, shade(a.topColor, -0.16));
  }

  // 목
  roundRect(ctx, 21, 22 + bounce, 6, 5, 2, skin);

  // 머리
  const hy = 4 + bounce;
  ellipse(ctx, 12 + faceX, hy, 24, 26, skin);
  // 볼 하이라이트
  ellipse(ctx, 14 + faceX, hy + 8, 8, 10, skinL);
  if (!back) {
    // 눈
    const eye = (x: number) => {
      if (a.eyes === "dot") {
        ellipse(ctx, x, hy + 11, 4, 4.5, DARK);
        ellipse(ctx, x + 1, hy + 11.5, 1.5, 1.5, "#ffffff");
      } else if (a.eyes === "smile") {
        ctx.strokeStyle = DARK;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x + 2, hy + 13, 2.2, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      } else if (a.eyes === "sparkle") {
        ellipse(ctx, x, hy + 10, 4.5, 5.5, DARK);
        ellipse(ctx, x + 1.2, hy + 10.5, 1.8, 1.8, "#ffffff");
        ellipse(ctx, x + 2.8, hy + 13, 1, 1, "#ffffff");
      } else {
        ctx.strokeStyle = DARK;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, hy + 13);
        ctx.quadraticCurveTo(x + 2, hy + 14.5, x + 4, hy + 13);
        ctx.stroke();
      }
    };
    eye(16 + faceX);
    eye(27 + faceX);
    // 볼터치·입
    ellipse(ctx, 14 + faceX, hy + 16, 4, 2.5, "rgba(255,154,168,0.55)");
    ellipse(ctx, 30 + faceX, hy + 16, 4, 2.5, "rgba(255,154,168,0.55)");
    ellipse(ctx, 22 + faceX, hy + 18, 4, 2, "#c0605a");
  } else {
    // 뒷머리 아래 귀
    if (a.hair !== "long" && a.hair !== "bob") {
      ellipse(ctx, 32, hy + 10, 5, 7, skinD);
    }
  }

  // 헤어
  const hc = a.hairColor;
  const hd = shade(hc, -0.18);
  ctx.fillStyle = hc;
  if (back) {
    ellipse(ctx, 11, hy - 1, 26, 28, hc);
    if (a.hair === "long") roundRect(ctx, 10, hy + 16, 28, 18, 6, hc);
    if (a.hair === "bob") roundRect(ctx, 9, hy + 8, 30, 16, 8, hc);
    roundRect(ctx, 12, hy + 20, 24, 3, 1, hd);
  } else {
    // 앞머리·정수리
    ellipse(ctx, 12 + faceX, hy - 2, 24, 14, hc);
    roundRect(ctx, 11 + faceX, hy + 2, 8, 8, 3, hc);
    roundRect(ctx, 22 + faceX, hy + 2, 10, 6, 3, hc);
    roundRect(ctx, 30 + faceX, hy + 2, 6, 8, 3, hc);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      roundRect(ctx, 10 + faceX, hy + 6, 5, 8, 2, hc);
      roundRect(ctx, 33 + faceX, hy + 6, 5, 8, 2, hc);
    }
    if (a.hair === "bob") {
      roundRect(ctx, 9 + faceX, hy + 4, 6, 16, 3, hc);
      roundRect(ctx, 33 + faceX, hy + 4, 6, 16, 3, hc);
    }
    if (a.hair === "long") {
      roundRect(ctx, 9 + faceX, hy + 4, 6, 28, 3, hc);
      roundRect(ctx, 33 + faceX, hy + 4, 6, 28, 3, hc);
    }
    // 가르마 음영
    ctx.fillStyle = hd;
    ctx.fillRect(18 + faceX, hy + 1, 12, 2);
  }
  if (a.hair === "spiky") {
    ctx.fillStyle = hc;
    for (const x of [14, 20, 26, 32]) {
      ctx.beginPath();
      ctx.moveTo(x + faceX, hy + 2);
      ctx.lineTo(x + 2 + faceX, hy - 4);
      ctx.lineTo(x + 4 + faceX, hy + 2);
      ctx.fill();
    }
  }
  if (a.hair === "bun") {
    ellipse(ctx, 18 + faceX, hy - 6, 12, 10, hc);
    ellipse(ctx, 20 + faceX, hy - 5, 8, 6, hd);
  }

  // 액세서리
  if (a.accessory === "glasses" && !back) {
    softStroke(ctx);
    for (const x of [15 + faceX, 26 + faceX]) {
      ctx.strokeRect(x, hy + 10, 7, 6);
    }
    ctx.beginPath();
    ctx.moveTo(22 + faceX, hy + 13);
    ctx.lineTo(26 + faceX, hy + 13);
    ctx.stroke();
  }
  if (a.accessory === "hat") {
    roundRect(ctx, 10 + faceX, hy - 4, 28, 10, 4, ACCENT);
    roundRect(ctx, 12 + faceX, hy - 1, 24, 3, 1, shade(ACCENT, 0.25));
    if (!back) roundRect(ctx, 8 + faceX, hy + 5, 32, 3, 1, shade(ACCENT, -0.2));
  }
  if (a.accessory === "headphones") {
    roundRect(ctx, 12 + faceX, hy - 2, 24, 4, 2, "#3a3a4a");
    roundRect(ctx, 8 + faceX, hy + 8, 6, 10, 3, ACCENT);
    roundRect(ctx, 34 + faceX, hy + 8, 6, 10, 3, ACCENT);
  }

  // 부드러운 외곽(머리)
  softStroke(ctx);
  ctx.beginPath();
  ctx.ellipse(24 + faceX, hy + 13, 12, 13, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

const cache = new Map<string, HTMLCanvasElement>();

/** 상 품질 심즈풍 스프라이트 시트 */
export function buildAvatarSheetHq(a: AvatarConfig): HTMLCanvasElement {
  const key = `hq:${JSON.stringify(a)}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const c = document.createElement("canvas");
  c.width = FRAME_W_HQ * FRAMES;
  c.height = FRAME_H_HQ * DIR_ROWS.length;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  for (let f = 0; f < FRAMES; f++) {
    for (const [row, dir] of DIR_ROWS.entries()) {
      if (dir === "right" || dir === "left") continue;
      drawSimsFront(ctx, f * FRAME_W_HQ, row * FRAME_H_HQ, a, f, dir === "up");
    }
  }

  // SE/NW 반전
  for (const [from, to] of [
    ["down", "right"],
    ["up", "left"],
  ] as const) {
    const src = DIR_ROWS.indexOf(from);
    const dst = DIR_ROWS.indexOf(to);
    for (let f = 0; f < FRAMES; f++) {
      ctx.save();
      ctx.translate((f + 1) * FRAME_W_HQ, dst * FRAME_H_HQ);
      ctx.scale(-1, 1);
      ctx.drawImage(c, f * FRAME_W_HQ, src * FRAME_H_HQ, FRAME_W_HQ, FRAME_H_HQ, 0, 0, FRAME_W_HQ, FRAME_H_HQ);
      ctx.restore();
    }
  }

  if (cache.size > 64) cache.clear();
  cache.set(key, c);
  return c;
}

export function avatarFrameSize(hq: boolean): { w: number; h: number } {
  return hq ? { w: FRAME_W_HQ, h: FRAME_H_HQ } : { w: 24, h: 32 };
}
