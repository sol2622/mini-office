// 상(high) 품질 전용 심즈풍 미니미.
// 실사/GTA 느낌이 아니라: 큰 머리, 짧은 몸, 부드러운 셀 셰이딩, 또렷한 큰 눈.
// 하·중은 avatar/draw.ts를 그대로 써요.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAMES, WALK_CYCLE, shade } from "./draw";

export const FRAME_W_HQ = 56;
export const FRAME_H_HQ = 84;
export { WALK_CYCLE };

type Ctx = CanvasRenderingContext2D;

function ellipse(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.4, w / 2), Math.max(0.4, h / 2), 0, 0, Math.PI * 2);
}

function fillEllipse(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string | CanvasGradient) {
  ellipse(ctx, x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillRound(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
  roundPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** 심즈식 2톤 셀 셰이딩: 밝은 면 + 가장자리 살짝 어두운 면 */
function celShade(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, color: string) {
  fillRound(ctx, x, y, w, h, r, color);
  fillRound(ctx, x, y + h * 0.55, w, h * 0.45, r, shade(color, -0.14));
  // 윗면 하이라이트 밴드
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.ellipse(x + w * 0.35, y + h * 0.28, w * 0.22, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * 심즈풍 캐릭터 (앞/뒤).
 * 비율: 머리 ≈ 프레임의 42%, 몸통 짧고 다리는 통통.
 */
function drawSimsChar(ctx: Ctx, ox: number, oy: number, a: AvatarConfig, frame: number, back: boolean) {
  const skin = SKIN_TONES[a.skin];
  const skinD = shade(skin, -0.12);
  const skinL = shade(skin, 0.16);
  const bounce = frame === 0 ? 0 : 1.4;
  const lLift = frame === 1 ? 2.5 : 0;
  const rLift = frame === 2 ? 2.5 : 0;
  const faceX = back ? 0 : -1.5;
  const cx = 28;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 발 그림자 (타원, 또렷하지 않게)
  fillEllipse(ctx, cx - 11, 78, 22, 6, "rgba(50, 28, 40, 0.2)");

  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;

  // --- 다리 (짧고 통통)
  const leg = (x: number, lift: number) => {
    const y = 58 + bounce - lift;
    celShade(ctx, x, y, 8, 16 - lift * 0.25, 4, legColor);
    if (a.bottom === "shorts" && a.top !== "dress") {
      celShade(ctx, x - 0.5, y, 9, 6, 3, a.bottomColor);
    }
    const sy = 72 + bounce - lift;
    if (a.shoes === "boots") {
      celShade(ctx, x - 1.5, sy - 4, 11, 10, 3, a.shoeColor);
      fillRound(ctx, x - 1.5, sy + 3, 11, 3, 1.5, shade(a.shoeColor, -0.25));
    } else {
      // 심즈풍 통굽 스니커
      fillRound(ctx, x - 2, sy, 12, 6, 3, a.shoeColor);
      fillRound(ctx, x - 2, sy + 3.5, 12, 2.5, 1.2, shade(a.shoeColor, -0.28));
      fillEllipse(ctx, x + 1, sy + 0.5, 5, 2, "rgba(255,255,255,0.35)");
    }
  };
  leg(17, lLift);
  leg(31, rLift);

  // --- 하의 / 치마
  if (a.top === "dress") {
    celShade(ctx, 14, 48 + bounce, 28, 14, 8, a.topColor);
    fillRound(ctx, 13, 58 + bounce, 30, 5, 2.5, shade(a.topColor, -0.18));
  } else if (a.bottom === "skirt") {
    celShade(ctx, 14, 52 + bounce, 28, 11, 7, a.bottomColor);
    fillRound(ctx, 13, 60 + bounce, 30, 4, 2, shade(a.bottomColor, -0.2));
  } else {
    celShade(ctx, 16, 52 + bounce, 24, 9, 5, a.bottomColor);
    fillRound(ctx, 16, 52 + bounce, 24, 2.5, 1.5, shade(a.bottomColor, -0.22));
  }

  // --- 팔 (짧고 둥글)
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, swing: number) => {
    const y = 34 + bounce + swing;
    celShade(ctx, x, y, 7, 18, 3.5, skin);
    celShade(ctx, x - 0.5, y, 8, longSleeve ? 15 : 6, 3.5, shade(a.topColor, -0.06));
  };
  arm(10, frame === 1 ? -1.8 : frame === 2 ? 1.8 : 0);
  arm(39, frame === 1 ? 1.8 : frame === 2 ? -1.8 : 0);

  // --- 몸통 (짧게)
  {
    const y = 32 + bounce;
    celShade(ctx, 16, y, 24, 22, 7, a.topColor);
    if (!back) {
      if (a.top === "tshirt") fillRound(ctx, 23, y, 10, 4, 2, skin);
      if (a.top === "hoodie") {
        fillRound(ctx, 16, y, 24, 5, 3, shade(a.topColor, -0.18));
        fillRound(ctx, 22, y + 6, 4, 7, 1.5, "#ffffff");
        fillRound(ctx, 30, y + 6, 4, 7, 1.5, "#ffffff");
      }
      if (a.top === "suit") {
        fillRound(ctx, 23, y, 10, 16, 2.5, "#ffffff");
        fillRound(ctx, 26, y + 2, 4, 12, 1.5, "#e0485a");
      }
    } else if (a.top === "hoodie") {
      fillRound(ctx, 18, y, 20, 10, 5, shade(a.topColor, -0.16));
    }
  }

  // --- 목
  fillRound(ctx, 24, 27 + bounce, 8, 7, 3, skin);
  fillEllipse(ctx, 23, 32 + bounce, 10, 3, "rgba(80, 40, 50, 0.12)");

  // --- 머리 (크게, 심즈 핵심)
  const hy = 2 + bounce;
  const hx = 10 + faceX;
  // 얼굴 베이스
  fillEllipse(ctx, hx, hy, 34, 36, skin);
  // 셀 셰이딩: 아래쪽 살짝 어둡게
  fillEllipse(ctx, hx + 2, hy + 16, 30, 18, shade(skin, -0.08));
  // 이마·광대 하이라이트
  fillEllipse(ctx, hx + 8, hy + 4, 14, 10, skinL);
  // 볼터치 (심즈 핑크)
  fillEllipse(ctx, hx + 3, hy + 18, 8, 5, "rgba(255, 150, 160, 0.4)");
  fillEllipse(ctx, hx + 22, hy + 18, 8, 5, "rgba(255, 150, 160, 0.4)");

  if (!back) {
    // 큰 눈
    const eye = (x: number) => {
      // 흰자
      fillEllipse(ctx, x, hy + 13, 9, 8, "#ffffff");
      if (a.eyes === "smile") {
        ctx.strokeStyle = "#2a2430";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(x + 4.5, hy + 18, 3, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      } else if (a.eyes === "sleepy") {
        ctx.strokeStyle = "#2a2430";
        ctx.lineWidth = 1.8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x + 0.5, hy + 17);
        ctx.quadraticCurveTo(x + 4.5, hy + 15, x + 8.5, hy + 17);
        ctx.stroke();
      } else {
        // 홍채 + 동공 + 캐치라이트 (심즈 기본)
        const iris = a.eyes === "sparkle" ? "#4a7fd4" : "#3a3a4a";
        fillEllipse(ctx, x + 1.5, hy + 14, 6, 6.2, iris);
        fillEllipse(ctx, x + 2.8, hy + 15.2, 3.2, 3.4, "#1a1a22");
        fillEllipse(ctx, x + 4.2, hy + 14.5, 2.2, 2.2, "#ffffff");
        if (a.eyes === "sparkle") fillEllipse(ctx, x + 5.5, hy + 17.5, 1.2, 1.2, "#ffffff");
      }
      // 눈썹
      ctx.strokeStyle = shade(a.hairColor, -0.25);
      ctx.lineWidth = 1.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + 0.5, hy + 12);
      ctx.quadraticCurveTo(x + 4.5, hy + 10.5, x + 8.5, hy + 12);
      ctx.stroke();
    };
    eye(15 + faceX);
    eye(30 + faceX);

    // 코 (작은 점)
    fillEllipse(ctx, cx - 1.5 + faceX * 0.3, hy + 22, 3, 2.2, skinD);
    // 입 (하트/미소)
    fillEllipse(ctx, cx - 4 + faceX * 0.2, hy + 25.5, 8, 3.2, "#e07080");
    fillEllipse(ctx, cx - 3 + faceX * 0.2, hy + 25, 6, 1.6, "rgba(255,200,200,0.45)");
  } else if (a.hair !== "long" && a.hair !== "bob") {
    fillEllipse(ctx, 38, hy + 14, 7, 9, skinD);
  }

  // --- 헤어 (볼륨감 있는 심즈 헤어)
  const hc = a.hairColor;
  const hd = shade(hc, -0.18);
  const hl = shade(hc, 0.2);
  if (back) {
    fillEllipse(ctx, 9, hy - 2, 38, 38, hc);
    fillEllipse(ctx, 14, hy + 4, 28, 24, hd);
    if (a.hair === "long") fillRound(ctx, 10, hy + 20, 36, 26, 10, hc);
    if (a.hair === "bob") fillRound(ctx, 9, hy + 10, 38, 22, 12, hc);
    fillEllipse(ctx, 18, hy + 2, 16, 8, hl);
  } else {
    // 정수리 반구
    fillEllipse(ctx, 10 + faceX, hy - 5, 34, 22, hc);
    // 옆머리
    fillRound(ctx, 9 + faceX, hy + 4, 8, 14, 4, hc);
    fillRound(ctx, 37 + faceX, hy + 4, 8, 14, 4, hc);
    // 앞머리 덩어리
    fillRound(ctx, 14 + faceX, hy + 1, 10, 10, 5, hc);
    fillRound(ctx, 26 + faceX, hy, 12, 9, 5, hc);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      fillRound(ctx, 8 + faceX, hy + 8, 6, 10, 3, hc);
      fillRound(ctx, 40 + faceX, hy + 8, 6, 10, 3, hc);
    }
    if (a.hair === "bob") {
      fillRound(ctx, 8 + faceX, hy + 6, 7, 20, 4, hc);
      fillRound(ctx, 39 + faceX, hy + 6, 7, 20, 4, hc);
    }
    if (a.hair === "long") {
      fillRound(ctx, 8 + faceX, hy + 6, 7, 36, 4, hc);
      fillRound(ctx, 39 + faceX, hy + 6, 7, 36, 4, hc);
    }
    // 가르마 하이라이트
    fillEllipse(ctx, 18 + faceX, hy - 2, 14, 7, "rgba(255,255,255,0.2)");
    ctx.fillStyle = hd;
    ctx.fillRect(22 + faceX, hy + 1, 10, 2);
  }
  if (a.hair === "spiky") {
    ctx.fillStyle = hc;
    for (const x of [14, 22, 30, 38]) {
      ctx.beginPath();
      ctx.moveTo(x + faceX, hy + 2);
      ctx.lineTo(x + 3 + faceX, hy - 8);
      ctx.lineTo(x + 6 + faceX, hy + 2);
      ctx.fill();
    }
  }
  if (a.hair === "bun") {
    fillEllipse(ctx, 20 + faceX, hy - 12, 16, 14, hc);
    fillEllipse(ctx, 23 + faceX, hy - 10, 10, 8, hd);
    fillEllipse(ctx, 24 + faceX, hy - 11, 6, 4, hl);
  }

  // --- 액세서리
  if (a.accessory === "glasses" && !back) {
    ctx.strokeStyle = "#2a2438";
    ctx.lineWidth = 1.7;
    for (const x of [15 + faceX, 30 + faceX]) {
      ctx.beginPath();
      ctx.ellipse(x + 4.5, hy + 17, 5.2, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(160, 200, 255, 0.15)";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(24.5 + faceX, hy + 17);
    ctx.lineTo(30 + faceX, hy + 17);
    ctx.stroke();
  }
  if (a.accessory === "hat") {
    const accent = "#ff6f91";
    fillRound(ctx, 10 + faceX, hy - 8, 34, 12, 5, accent);
    fillRound(ctx, 13 + faceX, hy - 4, 28, 4, 2, shade(accent, 0.25));
    if (!back) fillRound(ctx, 8 + faceX, hy + 4, 38, 4, 2, shade(accent, -0.18));
  }
  if (a.accessory === "headphones") {
    fillRound(ctx, 14 + faceX, hy - 4, 26, 5, 2.5, "#3a3a4a");
    celShade(ctx, 8 + faceX, hy + 8, 8, 12, 4, "#ff6f91");
    celShade(ctx, 38 + faceX, hy + 8, 8, 12, 4, "#ff6f91");
  }

  // 부드러운 얼굴 외곽 (검정 라인 대신 피부 톤)
  ctx.strokeStyle = shade(skin, -0.22);
  ctx.lineWidth = 1.1;
  ctx.globalAlpha = 0.35;
  ellipse(ctx, hx + 1, hy + 1, 32, 34);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore();
}

const cache = new Map<string, HTMLCanvasElement>();

/** 상 품질 심즈풍 스프라이트 시트 */
export function buildAvatarSheetHq(a: AvatarConfig): HTMLCanvasElement {
  const key = `sims4:${FRAME_W_HQ}x${FRAME_H_HQ}:${JSON.stringify(a)}`;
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
      drawSimsChar(ctx, f * FRAME_W_HQ, row * FRAME_H_HQ, a, f, dir === "up");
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
