// 상(high) 품질 전용 — 같은 SD(치비) 미니미를 부드러운 벡터 음영(그라데이션·하이라이트·외곽선)으로 크게 그려요.
// 하·중(avatar/draw.ts)의 픽셀 치비와 같은 비율(큰 머리, 작은 몸)이고, 프레임만 더 커요(논리 24x32 → 3.5배).
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAMES, WALK_CYCLE, shade } from "./draw";

export const FRAME_W_HQ = 84;
export const FRAME_H_HQ = 112;
export { WALK_CYCLE };

const K = 3.5; // 논리 좌표(24x32) → 픽셀
const LINE = "#7a4a5a"; // 부드러운 외곽선
const DARK = "#4a3040";
const ACCENT = "#ff6f91";

type Ctx = CanvasRenderingContext2D;

function ellPath(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
}
function rrPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
/** 채우고 부드러운 외곽선을 둘러요 */
function paint(ctx: Ctx, fill: string | CanvasGradient, line = true) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (line) {
    ctx.lineWidth = 0.55;
    ctx.strokeStyle = LINE;
    ctx.lineJoin = "round";
    ctx.stroke();
  }
}
function vgrad(ctx: Ctx, y0: number, y1: number, c0: string, c1: string) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  return g;
}
function rgrad(ctx: Ctx, x: number, y: number, r0: number, r1: number, c0: string, c1: string) {
  const g = ctx.createRadialGradient(x, y, r0, x, y, r1);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  return g;
}

/** 앞머리 아래 경계를 오른쪽 → 왼쪽으로 그려요(머리 돔 오른쪽 끝에서 이어져요) */
function bangs(ctx: Ctx, hair: AvatarConfig["hair"]) {
  switch (hair) {
    case "short":
      ctx.lineTo(21.6, 13);
      ctx.lineTo(20.2, 13);
      ctx.quadraticCurveTo(19.6, 9.4, 16, 8.6);
      ctx.quadraticCurveTo(12.4, 9.8, 10.4, 7.6);
      ctx.quadraticCurveTo(8.6, 10.4, 4.6, 10.8);
      ctx.lineTo(3.8, 13.4);
      ctx.lineTo(2.4, 13.4);
      break;
    case "bob":
      ctx.lineTo(22.4, 19);
      ctx.quadraticCurveTo(21.2, 20.2, 19.6, 19);
      ctx.quadraticCurveTo(19.8, 10, 14.4, 8.8);
      ctx.quadraticCurveTo(12.4, 7.2, 10.4, 8.8);
      ctx.quadraticCurveTo(4.2, 10, 4.4, 19);
      ctx.quadraticCurveTo(2.8, 20.2, 1.6, 19);
      break;
    case "long":
      ctx.lineTo(22.6, 25);
      ctx.quadraticCurveTo(21, 26.4, 19.6, 25);
      ctx.quadraticCurveTo(19.8, 10, 14.4, 8.8);
      ctx.quadraticCurveTo(12.4, 7.2, 10.4, 8.8);
      ctx.quadraticCurveTo(4.2, 10, 4.4, 25);
      ctx.quadraticCurveTo(2.8, 26.4, 1.4, 25);
      break;
    case "spiky":
      ctx.lineTo(21.8, 12.4);
      ctx.lineTo(19.6, 12.4);
      ctx.lineTo(18.4, 8.8);
      ctx.lineTo(16, 10.2);
      ctx.lineTo(13.6, 7.6);
      ctx.lineTo(11.2, 10.2);
      ctx.lineTo(8.8, 7.8);
      ctx.lineTo(6.2, 10.4);
      ctx.lineTo(4.4, 12.4);
      ctx.lineTo(2.2, 12.4);
      break;
    default: // bun
      ctx.lineTo(21.8, 12);
      ctx.lineTo(20, 12);
      ctx.quadraticCurveTo(19.2, 8.6, 15.4, 8.4);
      ctx.quadraticCurveTo(12, 6.8, 8.6, 8.4);
      ctx.quadraticCurveTo(4.8, 8.8, 4, 12);
      ctx.lineTo(2.2, 12);
  }
}

/** SD(치비) 미니미: 논리 좌표 24x32 */
function drawChibi(ctx: Ctx, ox: number, oy: number, a: AvatarConfig, frame: number, back: boolean) {
  const skin = SKIN_TONES[a.skin];
  const b = frame === 0 ? 0 : 0.5;
  const lLift = frame === 1 ? 1 : 0;
  const rLift = frame === 2 ? 1 : 0;
  const lk = back ? 0 : -0.5;
  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;
  const hc = a.hairColor;
  const hairFill = vgrad(ctx, 1, 20, shade(hc, 0.18), shade(hc, -0.12));
  const hcy = 11 + b;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(K, K);

  // 부드러운 접지 그림자
  ctx.fillStyle = rgrad(ctx, 12, 31, 0.5, 8, "rgba(80,40,50,0.28)", "rgba(80,40,50,0)");
  ctx.beginPath();
  ctx.ellipse(12, 31, 8, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 긴 머리·단발 뒷머리(앞모습)
  if (!back && (a.hair === "long" || a.hair === "bob")) {
    rrPath(ctx, 2.6, 10 + b, 18.8, a.hair === "long" ? 15.6 : 8.4, 4);
    paint(ctx, hairFill);
  }

  // 다리 + 신발
  const leg = (x: number, lift: number) => {
    rrPath(ctx, x, 26, 3, 3.4 - lift, 1.2);
    paint(ctx, legColor);
    if (a.bottom === "shorts" && a.top !== "dress") {
      rrPath(ctx, x - 0.2, 25.6, 3.4, 2.4, 1);
      paint(ctx, a.bottomColor);
    }
    const sy = 28.6 - lift;
    if (a.shoes === "boots") {
      rrPath(ctx, x - 0.5, sy - 2.2, 4, 4.6, 1.3);
      paint(ctx, vgrad(ctx, sy - 2, sy + 2, shade(a.shoeColor, 0.15), shade(a.shoeColor, -0.2)));
    } else {
      rrPath(ctx, x - 0.8, sy, 4.6, 2.6, 1.3);
      paint(ctx, vgrad(ctx, sy, sy + 2.6, shade(a.shoeColor, 0.2), shade(a.shoeColor, -0.2)));
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fillRect(x + 0.2, sy + 0.5, 2, 0.4);
    }
  };
  leg(8.4, lLift);
  leg(12.8, rLift);

  // 치마 / 원피스
  if (a.top === "dress" || a.bottom === "skirt") {
    const col = a.top === "dress" ? a.topColor : a.bottomColor;
    ctx.beginPath();
    ctx.moveTo(8, 24 + b);
    ctx.lineTo(16, 24 + b);
    ctx.quadraticCurveTo(18.6, 27, 18.8, 28);
    ctx.quadraticCurveTo(12, 29.4, 5.2, 28);
    ctx.quadraticCurveTo(5.4, 27, 8, 24 + b);
    ctx.closePath();
    paint(ctx, vgrad(ctx, 24, 28.6, shade(col, 0.1), shade(col, -0.16)));
  }

  // 팔(짧고 동글)
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, dy: number) => {
    rrPath(ctx, x, 20.8 + b + dy, 2.4, 5.2, 1.2);
    paint(ctx, skin);
    rrPath(ctx, x, 20.8 + b + dy, 2.4, longSleeve ? 4 : 2.4, 1.2);
    paint(ctx, shade(a.topColor, -0.06));
  };
  arm(5.6, frame === 1 ? -0.8 : frame === 2 ? 0.8 : 0);
  arm(16, frame === 1 ? 0.8 : frame === 2 ? -0.8 : 0);

  // 상의
  rrPath(ctx, 7.8, 19.8 + b, 8.4, 7, 2.6);
  paint(ctx, vgrad(ctx, 20, 27, shade(a.topColor, 0.14), shade(a.topColor, -0.1)));
  if (!back) {
    if (a.top === "tshirt") {
      ctx.beginPath();
      ctx.arc(12, 19.9 + b, 1.7, 0, Math.PI);
      paint(ctx, skin);
    }
    if (a.top === "hoodie") {
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 0.5;
      for (const x of [10.4, 13.6]) {
        ctx.beginPath();
        ctx.moveTo(x, 21 + b);
        ctx.lineTo(x, 24 + b);
        ctx.stroke();
      }
      rrPath(ctx, 9.6, 24 + b, 4.8, 2, 0.8);
      paint(ctx, shade(a.topColor, -0.14), false);
    }
    if (a.top === "suit") {
      ctx.beginPath();
      ctx.moveTo(10, 19.9 + b);
      ctx.lineTo(14, 19.9 + b);
      ctx.lineTo(12, 23.4 + b);
      ctx.closePath();
      paint(ctx, "#ffffff");
      ctx.beginPath();
      ctx.moveTo(11.4, 21 + b);
      ctx.lineTo(12.6, 21 + b);
      ctx.lineTo(13, 24.4 + b);
      ctx.lineTo(12, 25.2 + b);
      ctx.lineTo(11, 24.4 + b);
      ctx.closePath();
      paint(ctx, "#e0566a");
    }
    if (a.top === "dress") {
      ctx.beginPath();
      ctx.arc(12, 19.9 + b, 1.8, 0, Math.PI);
      paint(ctx, "#ffffff");
    }
  }
  // 긴 머리 뒷모습은 몸을 덮어요
  if (back && a.hair === "long") {
    rrPath(ctx, 3.2, 14 + b, 17.6, 11.6, 4);
    paint(ctx, hairFill);
  }

  // 머리(피부)
  ellPath(ctx, 12, hcy, 10, 9.2);
  paint(ctx, rgrad(ctx, 9, hcy - 3, 1, 12, shade(skin, 0.2), shade(skin, -0.1)));

  if (!back) {
    const eye = (cx: number) => {
      const cy = 14 + b;
      if (a.eyes === "dot") {
        ellPath(ctx, cx, cy, 1.35, 1.9);
        ctx.fillStyle = DARK;
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx - 0.4, cy - 0.7, 0.55, 0, 7);
        ctx.arc(cx + 0.4, cy + 0.9, 0.28, 0, 7);
        ctx.fill();
      } else if (a.eyes === "smile") {
        ctx.beginPath();
        ctx.arc(cx, cy + 0.8, 1.4, Math.PI * 1.08, Math.PI * 1.92);
        ctx.lineWidth = 0.75;
        ctx.lineCap = "round";
        ctx.strokeStyle = DARK;
        ctx.stroke();
      } else if (a.eyes === "sparkle") {
        ellPath(ctx, cx, cy, 1.75, 2.3);
        ctx.fillStyle = "#5a3a48";
        ctx.fill();
        ellPath(ctx, cx, cy + 0.5, 1.35, 1.7);
        ctx.fillStyle = rgrad(ctx, cx, cy + 1, 0.2, 1.8, "#e08ab0", "#9a5a7a");
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx - 0.6, cy - 0.8, 0.7, 0, 7);
        ctx.arc(cx + 0.6, cy + 0.9, 0.35, 0, 7);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy - 0.6, 1.4, Math.PI * 0.12, Math.PI * 0.88);
        ctx.lineWidth = 0.75;
        ctx.lineCap = "round";
        ctx.strokeStyle = DARK;
        ctx.stroke();
      }
    };
    eye(8.4 + lk);
    eye(14.6 + lk);
    // 볼터치 + 입
    ctx.fillStyle = "rgba(255,130,155,0.42)";
    for (const cx of [5.8 + lk, 17.2 + lk]) {
      ctx.beginPath();
      ctx.ellipse(cx, 17.4 + b, 1.7, 0.95, 0, 0, 7);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(11.5 + lk, 17.6 + b, 0.9, Math.PI * 0.1, Math.PI * 0.9);
    ctx.lineWidth = 0.45;
    ctx.strokeStyle = "#c8606a";
    ctx.stroke();
  }

  // 머리카락
  if (back) {
    ellPath(ctx, 12, hcy - 0.4, 10.9, 10);
    paint(ctx, hairFill);
    if (a.hair === "bob") {
      rrPath(ctx, 2, 11 + b, 20, 7.6, 3.6);
      paint(ctx, hairFill);
    }
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    ctx.ellipse(8.4, 5 + b, 3.4, 0.9, -0.3, 0, 7);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(12, hcy - 0.4, 10.9, 10, 0, Math.PI, Math.PI * 2);
    bangs(ctx, a.hair);
    ctx.closePath();
    paint(ctx, hairFill);
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.beginPath();
    ctx.ellipse(8, 4.8 + b, 3.2, 0.9, -0.3, 0, 7);
    ctx.fill();
  }
  if (a.hair === "spiky") {
    for (const x of [5, 8.6, 12, 15.4, 19]) {
      ctx.beginPath();
      ctx.moveTo(x - 1.8, 3.2 + b);
      ctx.lineTo(x, -0.2 + b);
      ctx.lineTo(x + 1.8, 3.2 + b);
      ctx.closePath();
      paint(ctx, hairFill);
    }
  }
  if (a.hair === "bun") {
    ellPath(ctx, 12, 1.8 + b, 3.6, 3.1);
    paint(ctx, rgrad(ctx, 11, 1, 0.5, 4, shade(hc, 0.25), shade(hc, -0.1)));
  }

  // 액세서리
  if (a.accessory === "glasses" && !back) {
    ctx.strokeStyle = "#7a4a5a";
    ctx.lineWidth = 0.55;
    for (const cx of [8.4 + lk, 14.6 + lk]) {
      rrPath(ctx, cx - 2.7, 11.6 + b, 5.4, 5.2, 2.2);
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(11.1 + lk, 13.8 + b);
    ctx.lineTo(11.9 + lk, 13.8 + b);
    ctx.stroke();
  }
  if (a.accessory === "hat") {
    ctx.beginPath();
    ctx.ellipse(12, hcy - 0.4, 11, 10, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(23, 7.6 + b);
    ctx.quadraticCurveTo(12, 6.2 + b, 1, 7.6 + b);
    ctx.closePath();
    paint(ctx, vgrad(ctx, 1, 8, shade(ACCENT, 0.3), ACCENT));
    ctx.beginPath();
    ctx.ellipse(12, 7.9 + b, 11.4, 1.1, 0, 0, Math.PI * 2);
    paint(ctx, shade(ACCENT, -0.2));
    ctx.beginPath();
    ctx.arc(12, 0.8 + b, 1.7, 0, 7);
    paint(ctx, "#ffffff");
  }
  if (a.accessory === "headphones") {
    ctx.beginPath();
    ctx.ellipse(12, hcy - 0.4, 10.6, 9.6, 0, Math.PI * 1.04, Math.PI * 1.96);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "#4a4258";
    ctx.stroke();
    for (const x of [0.4, 20.4]) {
      rrPath(ctx, x, 10 + b, 3.2, 6, 1.5);
      paint(ctx, vgrad(ctx, 10, 16, shade(ACCENT, 0.25), shade(ACCENT, -0.1)));
    }
  }
  ctx.restore();
}

const cache = new Map<string, HTMLCanvasElement>();

/** 상 품질 SD(치비) 스프라이트 시트 */
export function buildAvatarSheetHq(a: AvatarConfig): HTMLCanvasElement {
  const key = `chibi:${FRAME_W_HQ}x${FRAME_H_HQ}:${JSON.stringify(a)}`;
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
      drawChibi(ctx, f * FRAME_W_HQ, row * FRAME_H_HQ, a, f, dir === "up");
    }
  }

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
