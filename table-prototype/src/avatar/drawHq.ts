// 상(high) 품질 전용 — 의도적으로 과한 GTA/실사풍 이스터에그 아바타.
// 하·중(avatar/draw.ts)과 다른 파이프라인: 사실적 비율·사진형 음영·과도한 디테일.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAMES, WALK_CYCLE, shade } from "./draw";

export const FRAME_W_HQ = 72;
export const FRAME_H_HQ = 112;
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

function softNoise(ctx: Ctx, x: number, y: number, w: number, h: number, a = 0.04) {
  const img = ctx.getImageData(Math.floor(x), Math.floor(y), Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 255 * a;
    d[i] = Math.max(0, Math.min(255, d[i] + n));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
  }
  ctx.putImageData(img, Math.floor(x), Math.floor(y));
}

/** GTA급 과도한 실사 미니미 */
function drawGtaChar(ctx: Ctx, ox: number, oy: number, a: AvatarConfig, frame: number, back: boolean) {
  const skin = SKIN_TONES[a.skin];
  const skinD = shade(skin, -0.22);
  const skinL = shade(skin, 0.28);
  const skinM = shade(skin, -0.08);
  const bounce = frame === 0 ? 0 : 2;
  const lLift = frame === 1 ? 4 : 0;
  const rLift = frame === 2 ? 4 : 0;
  const faceX = back ? 0 : -2;
  const cx = 36;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 접지 그림자 (사진처럼 부드러운 타원)
  const sh = ctx.createRadialGradient(cx, 106, 1, cx, 107, 20);
  sh.addColorStop(0, "rgba(20,10,14,0.45)");
  sh.addColorStop(0.5, "rgba(20,10,14,0.15)");
  sh.addColorStop(1, "rgba(20,10,14,0)");
  ctx.fillStyle = sh;
  ctx.beginPath();
  ctx.ellipse(cx, 107, 18, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;

  const limb = (x: number, y: number, w: number, h: number, color: string) => {
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, shade(color, -0.25));
    g.addColorStop(0.35, shade(color, 0.12));
    g.addColorStop(0.7, color);
    g.addColorStop(1, shade(color, -0.3));
    fillRound(ctx, x, y, w, h, w * 0.45, g);
    // 스펙큘러
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(x + w * 0.25, y + 2, 1.5, h * 0.55);
  };

  // 다리 — 사실적 길이
  limb(22, 72 + bounce - lLift, 10, 26 - lLift * 0.3, legColor);
  limb(40, 72 + bounce - rLift, 10, 26 - rLift * 0.3, legColor);
  if (a.bottom === "shorts" && a.top !== "dress") {
    limb(21, 72 + bounce - lLift, 12, 9, a.bottomColor);
    limb(39, 72 + bounce - rLift, 12, 9, a.bottomColor);
  }

  // 신발
  const shoe = (x: number, lift: number) => {
    const sy = 96 + bounce - lift;
    if (a.shoes === "boots") {
      limb(x - 1, sy - 8, 14, 14, a.shoeColor);
      fillRound(ctx, x - 1, sy + 3, 14, 4, 2, shade(a.shoeColor, -0.35));
    } else {
      fillRound(ctx, x - 2, sy, 15, 8, 3.5, a.shoeColor);
      fillRound(ctx, x - 2, sy + 4.5, 15, 3.5, 1.5, shade(a.shoeColor, -0.35));
      const gloss = ctx.createLinearGradient(x, sy, x + 10, sy + 4);
      gloss.addColorStop(0, "rgba(255,255,255,0.35)");
      gloss.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gloss;
      ctx.fillRect(x, sy + 1, 8, 3);
    }
  };
  shoe(22, lLift);
  shoe(40, rLift);

  // 하의
  if (a.top === "dress") {
    const g = ctx.createLinearGradient(18, 60 + bounce, 54, 60 + bounce);
    g.addColorStop(0, shade(a.topColor, -0.2));
    g.addColorStop(0.5, shade(a.topColor, 0.15));
    g.addColorStop(1, shade(a.topColor, -0.25));
    fillRound(ctx, 18, 60 + bounce, 36, 20, 10, g);
  } else if (a.bottom === "skirt") {
    limb(18, 66 + bounce, 36, 14, a.bottomColor);
  } else {
    limb(20, 66 + bounce, 32, 12, a.bottomColor);
    fillRound(ctx, 20, 66 + bounce, 32, 3, 1.5, shade(a.bottomColor, -0.35));
  }

  // 팔
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, swing: number) => {
    const y = 42 + bounce + swing;
    limb(x, y, 9, 28, skin);
    limb(x - 0.5, y, 10, longSleeve ? 22 : 8, shade(a.topColor, -0.05));
  };
  arm(12, frame === 1 ? -2.5 : frame === 2 ? 2.5 : 0);
  arm(51, frame === 1 ? 2.5 : frame === 2 ? -2.5 : 0);

  // 몸통 — PBR 느낌 그라데이션
  {
    const y = 40 + bounce;
    const g = ctx.createLinearGradient(20, y, 52, y + 28);
    g.addColorStop(0, shade(a.topColor, 0.2));
    g.addColorStop(0.4, a.topColor);
    g.addColorStop(1, shade(a.topColor, -0.28));
    fillRound(ctx, 20, y, 32, 30, 8, g);
    // 패브릭 마이크로 디테일
    ctx.fillStyle = "rgba(0,0,0,0.06)";
    for (let i = 0; i < 6; i++) ctx.fillRect(22 + i * 5, y + 4, 1, 22);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(24, y + 3, 6, 18);
    if (!back) {
      if (a.top === "tshirt") fillRound(ctx, 30, y, 12, 6, 3, skin);
      if (a.top === "hoodie") {
        fillRound(ctx, 20, y, 32, 7, 4, shade(a.topColor, -0.22));
        fillRound(ctx, 28, y + 8, 5, 10, 2, "#f2f2f2");
        fillRound(ctx, 39, y + 8, 5, 10, 2, "#f2f2f2");
      }
      if (a.top === "suit") {
        fillRound(ctx, 30, y, 12, 22, 3, "#f8f8f8");
        fillRound(ctx, 34, y + 3, 4, 16, 1.5, "#b83240");
      }
    } else if (a.top === "hoodie") {
      fillRound(ctx, 24, y, 24, 14, 6, shade(a.topColor, -0.2));
    }
  }

  // 목 + AO
  fillRound(ctx, 31, 34 + bounce, 10, 9, 4, skin);
  fillEllipse(ctx, 29, 40 + bounce, 14, 4, "rgba(60,25,30,0.22)");

  // 머리 — 사실적 비율 + 과한 SSS/스펙큘러 (실사 미니미)
  const hy = 2 + bounce;
  const hx = 15 + faceX;
  const headG = ctx.createRadialGradient(hx + 16, hy + 14, 3, hx + 20, hy + 22, 28);
  headG.addColorStop(0, skinL);
  headG.addColorStop(0.4, skin);
  headG.addColorStop(0.75, skinM);
  headG.addColorStop(1, skinD);
  fillEllipse(ctx, hx, hy, 42, 44, headG);
  // 광대·턱 조각감
  fillEllipse(ctx, hx + 3, hy + 18, 14, 16, skinM);
  fillEllipse(ctx, hx + 25, hy + 18, 14, 16, skinM);
  fillEllipse(ctx, hx + 13, hy + 5, 18, 12, "rgba(255,255,255,0.28)");
  // 이마 SSS
  fillEllipse(ctx, hx + 10, hy + 8, 22, 10, "rgba(255,210,190,0.18)");
  // 볼 혈색
  fillEllipse(ctx, hx + 3, hy + 24, 12, 7, "rgba(220,90,100,0.32)");
  fillEllipse(ctx, hx + 27, hy + 24, 12, 7, "rgba(220,90,100,0.32)");

  if (!back) {
    const eye = (x: number) => {
      // 눈꺼풀 홈
      fillEllipse(ctx, x, hy + 16, 12, 10, shade(skin, -0.14));
      fillEllipse(ctx, x + 0.5, hy + 17, 11, 8.5, "#f7f3ec");
      if (a.eyes === "smile") {
        ctx.strokeStyle = "#1a1518";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(x + 6, hy + 23, 3.8, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      } else if (a.eyes === "sleepy") {
        ctx.strokeStyle = "#1a1518";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x + 1, hy + 21);
        ctx.quadraticCurveTo(x + 6, hy + 18, x + 11, hy + 21);
        ctx.stroke();
      } else {
        const iris = a.eyes === "sparkle" ? "#3a6fc4" : "#2a3340";
        fillEllipse(ctx, x + 2, hy + 18, 8, 7.5, iris);
        ctx.strokeStyle = shade(iris, -0.35);
        ctx.lineWidth = 1.1;
        ellipse(ctx, x + 2.4, hy + 18.4, 7, 6.5);
        ctx.stroke();
        fillEllipse(ctx, x + 3.6, hy + 19.5, 4.2, 4.2, "#0a0a10");
        fillEllipse(ctx, x + 5.4, hy + 18.6, 2.6, 2.6, "#ffffff");
        fillEllipse(ctx, x + 6.8, hy + 22, 1.3, 1.3, "rgba(255,255,255,0.75)");
      }
      ctx.strokeStyle = shade(a.hairColor, -0.4);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x + 0.5, hy + 15);
      ctx.quadraticCurveTo(x + 6, hy + 12, x + 11.5, hy + 15.5);
      ctx.stroke();
    };
    eye(20 + faceX);
    eye(40 + faceX);

    // 코 (입체)
    fillEllipse(ctx, cx - 3.5 + faceX * 0.2, hy + 27, 7, 6, skinD);
    fillEllipse(ctx, cx - 2.5 + faceX * 0.2, hy + 26, 5, 3.5, skinL);
    // 입술
    fillEllipse(ctx, cx - 7 + faceX * 0.15, hy + 34, 14, 5.5, "#a04855");
    fillEllipse(ctx, cx - 6 + faceX * 0.15, hy + 33.2, 12, 2.8, "rgba(255,160,170,0.45)");
    ctx.strokeStyle = "rgba(80,20,30,0.4)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx - 5 + faceX * 0.15, hy + 36);
    ctx.quadraticCurveTo(cx + faceX * 0.15, hy + 37.5, cx + 5 + faceX * 0.15, hy + 36);
    ctx.stroke();
  } else if (a.hair !== "long" && a.hair !== "bob") {
    fillEllipse(ctx, 48, hy + 16, 8, 11, skinD);
  }

  // 헤어 — 가닥·볼륨 과장
  const hc = a.hairColor;
  const hd = shade(hc, -0.28);
  const hl = shade(hc, 0.25);
  if (back) {
    fillEllipse(ctx, 14, hy - 2, 44, 46, hc);
    fillEllipse(ctx, 18, hy + 6, 36, 32, hd);
    if (a.hair === "long") fillRound(ctx, 14, hy + 24, 44, 36, 12, hc);
    if (a.hair === "bob") fillRound(ctx, 13, hy + 12, 46, 28, 14, hc);
    fillEllipse(ctx, 24, hy + 4, 20, 10, hl);
  } else {
    fillEllipse(ctx, 14 + faceX, hy - 6, 42, 26, hc);
    fillRound(ctx, 13 + faceX, hy + 4, 10, 16, 5, hc);
    fillRound(ctx, 47 + faceX, hy + 4, 10, 16, 5, hc);
    fillRound(ctx, 18 + faceX, hy + 1, 12, 12, 6, hc);
    fillRound(ctx, 32 + faceX, hy, 14, 11, 6, hc);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      fillRound(ctx, 12 + faceX, hy + 10, 8, 12, 4, hc);
      fillRound(ctx, 50 + faceX, hy + 10, 8, 12, 4, hc);
    }
    if (a.hair === "bob") {
      fillRound(ctx, 12 + faceX, hy + 8, 9, 24, 5, hc);
      fillRound(ctx, 49 + faceX, hy + 8, 9, 24, 5, hc);
    }
    if (a.hair === "long") {
      fillRound(ctx, 12 + faceX, hy + 8, 9, 44, 5, hc);
      fillRound(ctx, 49 + faceX, hy + 8, 9, 44, 5, hc);
    }
    // 가닥 하이라이트
    ctx.strokeStyle = rgbaLike(hl, 0.55);
    ctx.lineWidth = 1.4;
    for (const x of [22, 30, 38, 46]) {
      ctx.beginPath();
      ctx.moveTo(x + faceX, hy);
      ctx.quadraticCurveTo(x + 2 + faceX, hy + 10, x - 1 + faceX, hy + 18);
      ctx.stroke();
    }
  }
  if (a.hair === "spiky") {
    ctx.fillStyle = hc;
    for (const x of [20, 30, 40, 50]) {
      ctx.beginPath();
      ctx.moveTo(x + faceX, hy + 2);
      ctx.lineTo(x + 4 + faceX, hy - 10);
      ctx.lineTo(x + 8 + faceX, hy + 2);
      ctx.fill();
    }
  }
  if (a.hair === "bun") {
    fillEllipse(ctx, 26 + faceX, hy - 14, 20, 16, hc);
    fillEllipse(ctx, 30 + faceX, hy - 12, 12, 10, hd);
    fillEllipse(ctx, 32 + faceX, hy - 13, 7, 5, hl);
  }

  if (a.accessory === "glasses" && !back) {
    ctx.strokeStyle = "#1a1a22";
    ctx.lineWidth = 2;
    for (const x of [20 + faceX, 39 + faceX]) {
      ctx.beginPath();
      ctx.ellipse(x + 5.5, hy + 20, 6.5, 5.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(140,190,255,0.18)";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(31.5 + faceX, hy + 20);
    ctx.lineTo(39 + faceX, hy + 20);
    ctx.stroke();
  }
  if (a.accessory === "hat") {
    const accent = "#ff6f91";
    fillRound(ctx, 14 + faceX, hy - 10, 42, 14, 6, accent);
    fillRound(ctx, 18 + faceX, hy - 5, 34, 5, 2, shade(accent, 0.3));
    if (!back) fillRound(ctx, 12 + faceX, hy + 5, 46, 5, 2, shade(accent, -0.2));
  }
  if (a.accessory === "headphones") {
    fillRound(ctx, 18 + faceX, hy - 5, 34, 6, 3, "#22222c");
    limb(12 + faceX, hy + 10, 10, 16, "#ff6f91");
    limb(50 + faceX, hy + 10, 10, 16, "#ff6f91");
  }

  // 림라이트
  ctx.strokeStyle = "rgba(255,240,220,0.25)";
  ctx.lineWidth = 1.5;
  ellipse(ctx, hx + 2, hy + 2, 36, 38);
  ctx.stroke();

  ctx.restore();

  // 필름 그레인급 노이즈 (transform 영향 없는 절대 좌표)
  try {
    softNoise(ctx, ox + 12, oy + 2, 48, 100, 0.035);
  } catch {
    /* getImageData 실패 시 무시 */
  }
}

function rgbaLike(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const cache = new Map<string, HTMLCanvasElement>();

/** 상 품질 GTA/실사 이스터에그 스프라이트 시트 */
export function buildAvatarSheetHq(a: AvatarConfig): HTMLCanvasElement {
  const key = `gta:${FRAME_W_HQ}x${FRAME_H_HQ}:${JSON.stringify(a)}`;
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
      drawGtaChar(ctx, f * FRAME_W_HQ, row * FRAME_H_HQ, a, f, dir === "up");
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
