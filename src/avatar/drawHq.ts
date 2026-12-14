// 상(high) 품질 전용 실사풍 미니미.
// 하·중은 avatar/draw.ts(픽셀)를 그대로 쓰고, 여기 시트만 품질===high 일 때 써요.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import { DIR_ROWS, FRAMES, WALK_CYCLE, shade } from "./draw";

export const FRAME_W_HQ = 64;
export const FRAME_H_HQ = 96;
export { WALK_CYCLE };

type Ctx = CanvasRenderingContext2D;

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function ellipse(ctx: Ctx, x: number, y: number, w: number, h: number) {
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h / 2, Math.max(0.5, w / 2), Math.max(0.5, h / 2), 0, 0, Math.PI * 2);
}

function fillEllipse(ctx: Ctx, x: number, y: number, w: number, h: number, fill: string) {
  ellipse(ctx, x, y, w, h);
  ctx.fillStyle = fill;
  ctx.fill();
}

function roundPill(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function fillPill(ctx: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string) {
  roundPill(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** 타원 위 방사형 그라데이션(피부/천 하이라이트) */
function radialFill(
  ctx: Ctx,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  c0: string,
  c1: string,
) {
  const g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
  g.addColorStop(0, c0);
  g.addColorStop(1, c1);
  return g;
}

/** 세로 천 주름 */
function fabricSheen(ctx: Ctx, x: number, y: number, w: number, h: number, base: string) {
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, shade(base, -0.18));
  g.addColorStop(0.22, shade(base, 0.08));
  g.addColorStop(0.5, base);
  g.addColorStop(0.72, shade(base, 0.12));
  g.addColorStop(1, shade(base, -0.22));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  // 미세한 하이라이트 줄
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (let i = 0; i < 3; i++) {
    const lx = x + w * (0.2 + i * 0.25);
    ctx.fillRect(lx, y + 1, 1.2, h - 2);
  }
}

/**
 * 실사에 가깝게: 부드러운 피부 그라데이션, 천 주름, 눈 하이라이트, 접지 그림자.
 * back=false: SW 앞모습, back=true: NE 뒷모습
 */
function drawPhotorealFront(ctx: Ctx, ox: number, oy: number, a: AvatarConfig, frame: number, back: boolean) {
  const skin = SKIN_TONES[a.skin];
  const skinD = shade(skin, -0.16);
  const skinL = shade(skin, 0.22);
  const skinWarm = shade(skin, 0.08);
  const bounce = frame === 0 ? 0 : 1.6;
  const lLift = frame === 1 ? 3.2 : 0;
  const rLift = frame === 2 ? 3.2 : 0;
  const faceX = back ? 0 : -2;
  const cx = 32;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  // 발 아래 부드러운 접지 그림자
  const shadow = ctx.createRadialGradient(cx, 90, 2, cx, 91, 16);
  shadow.addColorStop(0, "rgba(30,16,22,0.35)");
  shadow.addColorStop(0.55, "rgba(30,16,22,0.12)");
  shadow.addColorStop(1, "rgba(30,16,22,0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, 91, 15, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;

  const drawLeg = (x: number, lift: number) => {
    const y = 68 + bounce - lift;
    const h = 18 - lift * 0.35;
    const g = ctx.createLinearGradient(x, y, x + 10, y);
    g.addColorStop(0, shade(legColor, -0.12));
    g.addColorStop(0.45, legColor);
    g.addColorStop(1, shade(legColor, -0.18));
    roundPill(ctx, x, y, 10, h, 4.5);
    ctx.fillStyle = g;
    ctx.fill();

    if (a.bottom === "shorts" && a.top !== "dress") {
      fillPill(ctx, x - 0.5, y, 11, 7, 3, a.bottomColor);
      ctx.save();
      roundPill(ctx, x, y + 1, 10, 5, 2);
      ctx.clip();
      fabricSheen(ctx, x, y + 1, 10, 5, a.bottomColor);
      ctx.restore();
    }

    const sy = 84 + bounce - lift;
    if (a.shoes === "boots") {
      fillPill(ctx, x - 1.5, sy - 6, 13, 12, 3.5, a.shoeColor);
      fillPill(ctx, x - 1.5, sy + 2, 13, 4, 2, shade(a.shoeColor, -0.25));
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(x + 1, sy - 4, 2, 6);
    } else {
      fillPill(ctx, x - 2, sy, 14, 7, 3, a.shoeColor);
      fillPill(ctx, x - 2, sy + 3.5, 14, 3.5, 1.5, shade(a.shoeColor, -0.28));
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.beginPath();
      ctx.ellipse(x + 5, sy + 1.5, 3, 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawLeg(20, lLift);
  drawLeg(34, rLift);

  // 하의 / 원피스
  if (a.top === "dress") {
    const y = 58 + bounce;
    ctx.save();
    roundPill(ctx, 17, y, 30, 16, 8);
    ctx.clip();
    fabricSheen(ctx, 17, y, 30, 16, a.topColor);
    ctx.restore();
    fillPill(ctx, 16, y + 12, 32, 6, 3, shade(a.topColor, -0.2));
  } else if (a.bottom === "skirt") {
    const y = 62 + bounce;
    ctx.save();
    roundPill(ctx, 17, y, 30, 12, 7);
    ctx.clip();
    fabricSheen(ctx, 17, y, 30, 12, a.bottomColor);
    ctx.restore();
    fillPill(ctx, 16, y + 9, 32, 5, 2.5, shade(a.bottomColor, -0.22));
  } else {
    const y = 62 + bounce;
    ctx.save();
    roundPill(ctx, 19, y, 26, 10, 5);
    ctx.clip();
    fabricSheen(ctx, 19, y, 26, 10, a.bottomColor);
    ctx.restore();
    ctx.fillStyle = shade(a.bottomColor, -0.28);
    ctx.fillRect(19, y, 26, 2.2);
  }

  // 팔
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const drawArm = (x: number, swing: number) => {
    const y = 40 + bounce + swing;
    const sleeveH = longSleeve ? 18 : 7;
    const armG = radialFill(ctx, x + 4, y + 6, 1, 9, skinL, skinD);
    roundPill(ctx, x, y, 8, 22, 4);
    ctx.fillStyle = armG;
    ctx.fill();
    ctx.save();
    roundPill(ctx, x - 0.5, y, 9, sleeveH, 4);
    ctx.clip();
    fabricSheen(ctx, x - 0.5, y, 9, sleeveH, shade(a.topColor, -0.05));
    ctx.restore();
  };
  drawArm(12, frame === 1 ? -2 : frame === 2 ? 2 : 0);
  drawArm(44, frame === 1 ? 2 : frame === 2 ? -2 : 0);

  // 몸통
  {
    const y = 38 + bounce;
    ctx.save();
    roundPill(ctx, 19, y, 26, 26, 7);
    ctx.clip();
    fabricSheen(ctx, 19, y, 26, 26, a.topColor);
    const hg = ctx.createLinearGradient(20, y, 28, y + 20);
    hg.addColorStop(0, "rgba(255,255,255,0.22)");
    hg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hg;
    ctx.fillRect(20, y + 1, 8, 20);
    const ao = ctx.createLinearGradient(19, y, 45, y);
    ao.addColorStop(0, "rgba(0,0,0,0.14)");
    ao.addColorStop(0.2, "rgba(0,0,0,0)");
    ao.addColorStop(0.8, "rgba(0,0,0,0)");
    ao.addColorStop(1, "rgba(0,0,0,0.16)");
    ctx.fillStyle = ao;
    ctx.fillRect(19, y, 26, 26);
    if (!back) {
      if (a.top === "tshirt") fillPill(ctx, 27, y, 10, 5, 2.5, skin);
      if (a.top === "hoodie") {
        fillPill(ctx, 19, y, 26, 6, 3, shade(a.topColor, -0.2));
        fillPill(ctx, 26, y + 6, 4, 9, 1.5, "#f4f4f4");
        fillPill(ctx, 34, y + 6, 4, 9, 1.5, "#f4f4f4");
      }
      if (a.top === "suit") {
        fillPill(ctx, 27, y, 10, 18, 2.5, "#f7f7f7");
        fillPill(ctx, 30, y + 3, 4, 14, 1.5, "#c0394a");
        ctx.strokeStyle = "rgba(20,20,30,0.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(27, y + 2);
        ctx.lineTo(32, y + 18);
        ctx.moveTo(37, y + 2);
        ctx.lineTo(32, y + 18);
        ctx.stroke();
      }
    } else if (a.top === "hoodie") {
      fillPill(ctx, 22, y, 20, 12, 5, shade(a.topColor, -0.18));
    }
    ctx.restore();
  }

  // 목 + 턱 그림자
  fillPill(ctx, 28, 32 + bounce, 8, 8, 3, skin);
  ctx.fillStyle = "rgba(80,40,40,0.18)";
  ctx.beginPath();
  ctx.ellipse(cx, 38 + bounce, 7, 2.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 머리
  const hy = 6 + bounce;
  const hx = 14 + faceX;
  // 피부 베이스
  ellipse(ctx, hx, hy, 34, 36);
  const headG = radialFill(ctx, hx + 12, hy + 12, 2, 22, skinL, skinD);
  ctx.fillStyle = headG;
  ctx.fill();
  // 따뜻한 볼 톤
  fillEllipse(ctx, hx + 4, hy + 14, 10, 12, rgba(skinWarm, 0.35));
  fillEllipse(ctx, hx + 20, hy + 14, 10, 12, rgba(skinWarm, 0.28));
  // 이마 하이라이트
  fillEllipse(ctx, hx + 10, hy + 4, 12, 8, "rgba(255,255,255,0.16)");

  if (!back) {
    const eye = (x: number) => {
      // 흰자
      fillEllipse(ctx, x, hy + 14, 7.5, 6.5, "#f7f4ef");
      // 홍채
      const iris = a.eyes === "sparkle" ? "#3d6fb8" : "#2c3344";
      fillEllipse(ctx, x + 1.2, hy + 14.5, 5, 5.2, iris);
      fillEllipse(ctx, x + 2, hy + 15.5, 2.8, 2.8, "#12141c");
      // 캐치라이트
      fillEllipse(ctx, x + 3.2, hy + 15, 1.6, 1.6, "#ffffff");
      if (a.eyes === "sparkle") fillEllipse(ctx, x + 4.2, hy + 17.5, 1, 1, "#ffffff");
      if (a.eyes === "smile") {
        ctx.strokeStyle = "#1a1a22";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(x + 3.5, hy + 18, 2.4, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      } else if (a.eyes === "sleepy") {
        ctx.strokeStyle = "#1a1a22";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, hy + 16);
        ctx.quadraticCurveTo(x + 3.5, hy + 14.2, x + 7, hy + 16);
        ctx.stroke();
      }
    };
    eye(20 + faceX);
    eye(35 + faceX);

    // 볼터치
    fillEllipse(ctx, 18 + faceX, hy + 22, 7, 4, "rgba(255,140,150,0.35)");
    fillEllipse(ctx, 37 + faceX, hy + 22, 7, 4, "rgba(255,140,150,0.35)");
    // 입술
    fillEllipse(ctx, 28 + faceX, hy + 26, 7, 3.2, "#b85a62");
    fillEllipse(ctx, 29 + faceX, hy + 25.5, 5, 1.6, "rgba(255,180,180,0.35)");
  } else if (a.hair !== "long" && a.hair !== "bob") {
    fillEllipse(ctx, 42, hy + 14, 7, 10, skinD);
  }

  // 헤어 (레이어드 소프트 실루엣)
  const hc = a.hairColor;
  const hd = shade(hc, -0.22);
  const hl = shade(hc, 0.18);
  if (back) {
    fillEllipse(ctx, 13, hy - 2, 38, 40, hc);
    fillEllipse(ctx, 16, hy + 2, 30, 28, hd);
    if (a.hair === "long") fillPill(ctx, 12, hy + 22, 40, 28, 10, hc);
    if (a.hair === "bob") fillPill(ctx, 11, hy + 10, 42, 24, 12, hc);
    // 뒷머리 하이라이트
    fillEllipse(ctx, 22, hy + 4, 18, 10, rgba(hl, 0.35));
  } else {
    fillEllipse(ctx, 14 + faceX, hy - 4, 34, 20, hc);
    fillPill(ctx, 13 + faceX, hy + 2, 10, 12, 4, hc);
    fillPill(ctx, 28 + faceX, hy + 1, 12, 10, 4, hc);
    fillPill(ctx, 40 + faceX, hy + 2, 8, 12, 4, hc);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      fillPill(ctx, 12 + faceX, hy + 8, 7, 12, 3, hc);
      fillPill(ctx, 44 + faceX, hy + 8, 7, 12, 3, hc);
    }
    if (a.hair === "bob") {
      fillPill(ctx, 11 + faceX, hy + 6, 8, 22, 4, hc);
      fillPill(ctx, 44 + faceX, hy + 6, 8, 22, 4, hc);
    }
    if (a.hair === "long") {
      fillPill(ctx, 11 + faceX, hy + 6, 8, 40, 4, hc);
      fillPill(ctx, 44 + faceX, hy + 6, 8, 40, 4, hc);
    }
    // 가르마·광택
    ctx.fillStyle = rgba(hd, 0.85);
    ctx.fillRect(24 + faceX, hy + 1, 14, 2.5);
    fillEllipse(ctx, 20 + faceX, hy - 1, 14, 8, rgba(hl, 0.4));
  }
  if (a.hair === "spiky") {
    ctx.fillStyle = hc;
    for (const x of [18, 26, 34, 42]) {
      ctx.beginPath();
      ctx.moveTo(x + faceX, hy + 3);
      ctx.lineTo(x + 3 + faceX, hy - 7);
      ctx.lineTo(x + 6 + faceX, hy + 3);
      ctx.fill();
    }
  }
  if (a.hair === "bun") {
    fillEllipse(ctx, 24 + faceX, hy - 10, 16, 14, hc);
    fillEllipse(ctx, 27 + faceX, hy - 8, 10, 8, hd);
    fillEllipse(ctx, 28 + faceX, hy - 9, 6, 4, rgba(hl, 0.45));
  }

  // 액세서리
  if (a.accessory === "glasses" && !back) {
    ctx.strokeStyle = "rgba(30,30,40,0.85)";
    ctx.lineWidth = 1.6;
    for (const x of [19 + faceX, 34 + faceX]) {
      ctx.beginPath();
      ctx.ellipse(x + 4, hy + 17, 5, 4.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(180,210,255,0.12)";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(28 + faceX, hy + 17);
    ctx.lineTo(34 + faceX, hy + 17);
    ctx.stroke();
  }
  if (a.accessory === "hat") {
    const accent = "#ff6f91";
    fillPill(ctx, 12 + faceX, hy - 6, 38, 12, 5, accent);
    fillPill(ctx, 15 + faceX, hy - 2, 32, 4, 2, shade(accent, 0.25));
    if (!back) fillPill(ctx, 10 + faceX, hy + 6, 42, 4, 2, shade(accent, -0.2));
  }
  if (a.accessory === "headphones") {
    fillPill(ctx, 16 + faceX, hy - 3, 30, 5, 2.5, "#2e2e3a");
    fillPill(ctx, 10 + faceX, hy + 10, 8, 14, 4, "#ff6f91");
    fillPill(ctx, 44 + faceX, hy + 10, 8, 14, 4, "#ff6f91");
  }

  // 림라이트(실사 느낌)
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = 1.25;
  ellipse(ctx, hx + 1, hy + 2, 32, 34);
  ctx.stroke();

  ctx.restore();
}

const cache = new Map<string, HTMLCanvasElement>();

/** 상 품질 실사풍 스프라이트 시트 */
export function buildAvatarSheetHq(a: AvatarConfig): HTMLCanvasElement {
  const key = `photo:${FRAME_W_HQ}x${FRAME_H_HQ}:${JSON.stringify(a)}`;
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
      drawPhotorealFront(ctx, f * FRAME_W_HQ, row * FRAME_H_HQ, a, f, dir === "up");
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
