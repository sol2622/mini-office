// SD(치비) 미니미: 큰 둥근 머리 + 작은 몸. 파츠(피부/헤어/눈/상의/하의/신발/액세서리)별로 겹쳐 그려서 스프라이트 시트를 만들어요.
// 시트 레이아웃: 프레임 24x32px, 가로 3프레임(서기, 왼발, 오른발) x 세로 4방향(down, left, right, up).
// 아이소메트릭 방향: down=SW(앞모습, 화면 왼쪽 아래), right=SE(앞모습, 오른쪽 아래),
//                    up=NE(뒷모습, 오른쪽 위), left=NW(뒷모습, 왼쪽 위).
// SW 앞모습과 NE 뒷모습을 그리고, SE·NW는 좌우 반전해서 만들어요.
// 나중에 그린 PNG로 바꾸고 싶으면 같은 레이아웃의 시트를 만들어 manifest에서 연결하면 돼요.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import type { Dir } from "../shared/protocol";

export const FRAME_W = 24;
export const FRAME_H = 32;
export const FRAMES = 3;
export const DIR_ROWS: Dir[] = ["down", "left", "right", "up"];
/** 걷기 사이클: 서기 → 왼발 → 서기 → 오른발 */
export const WALK_CYCLE = [0, 1, 0, 2];

const OUTLINE = [112, 68, 82]; // 부드러운 자주갈색 외곽선(검정 대신)
const ACCENT = "#ff6f91";
const DARK = "#4a3040";

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

type Px = (x: number, y: number, w: number, h: number, c: string) => void;

/** back=false: SW(왼쪽 아래를 보는 앞모습), back=true: NE(오른쪽 위를 보는 뒷모습). 머리가 큰 SD(치비) 비율: 머리 20x18, 몸 8x7 */
function drawFront(p: Px, a: AvatarConfig, frame: number, back: boolean) {
  const lk = back ? 0 : -1; // 얼굴을 화면 왼쪽으로 살짝 돌려요
  const skin = SKIN_TONES[a.skin];
  const skinS = shade(skin, -0.1);
  const b = frame === 0 ? 0 : 1; // 걸을 때 몸이 살짝 들썩
  const lLift = frame === 1 ? 1 : 0;
  const rLift = frame === 2 ? 1 : 0;
  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;
  const HCY = 11 + b; // 머리 중심 y
  /** 타원 안의 픽셀을 채워요(keep으로 일부만) */
  const ell = (cx: number, cy: number, rx: number, ry: number, col: string, keep?: (x: number, y: number) => boolean) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1 && (!keep || keep(x, y))) p(x, y, 1, 1, col);
      }
  };
  const hc = a.hairColor;
  const hd = shade(hc, -0.2);
  const hl = shade(hc, 0.3);

  // 긴 머리·단발은 몸 뒤로 깔리는 머리카락(앞모습)
  if (!back) {
    if (a.hair === "long") {
      p(3, 12 + b, 18, 12, hc);
      p(4, 24 + b, 16, 2, hc);
      p(4, 25 + b, 16, 1, hd);
    }
    if (a.hair === "bob") p(2, 11 + b, 20, 7, hc);
  }

  // 다리 + 신발 (짧고 통통)
  const leg = (x: number, lift: number) => {
    p(x, 26, 3, 3 - lift, legColor);
    if (a.bottom === "shorts" && a.top !== "dress") p(x, 26, 3, 2, a.bottomColor);
    const sy = 29 - lift;
    if (a.shoes === "boots") {
      p(x - 1, sy - 2, 5, 4, a.shoeColor);
      p(x - 1, sy + 1, 5, 1, shade(a.shoeColor, -0.3));
    } else {
      p(x - 1, sy, 5, 2, a.shoeColor);
      p(x - 1, sy + 1, 5, 1, shade(a.shoeColor, -0.25));
      p(x, sy, 2, 1, shade(a.shoeColor, 0.3));
    }
  };
  leg(8, lLift);
  leg(13, rLift);

  // 치마 / 원피스 치마
  if (a.top === "dress") {
    p(7, 24 + b, 10, 3, a.topColor);
    p(6, 26 + b, 12, 2, a.topColor);
    p(6, 27 + b, 12, 1, shade(a.topColor, -0.15));
  } else if (a.bottom === "skirt") {
    p(7, 25 + b, 10, 2, a.bottomColor);
    p(6, 26 + b, 12, 2, a.bottomColor);
    p(6, 27 + b, 12, 1, shade(a.bottomColor, -0.2));
  } else p(8, 25 + b, 8, 1, shade(a.bottomColor, -0.2)); // 허리

  // 팔(짧고 동글)
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, dy: number) => {
    p(x, 21 + b + dy, 2, 5, skin);
    p(x, 21 + b + dy, 2, longSleeve ? 4 : 2, shade(a.topColor, -0.08));
    p(x, 25 + b + dy, 2, 1, skinS);
  };
  arm(6, frame === 1 ? -1 : frame === 2 ? 1 : 0);
  arm(16, frame === 1 ? 1 : frame === 2 ? -1 : 0);

  // 상의
  p(8, 20 + b, 8, 6, a.topColor);
  p(8, 25 + b, 8, 1, shade(a.topColor, -0.14));
  p(8, 20 + b, 2, 5, shade(a.topColor, 0.12));
  if (!back) {
    if (a.top === "tshirt") p(10, 20 + b, 4, 1, skin);
    if (a.top === "hoodie") {
      p(10, 21 + b, 1, 3, "#ffffff");
      p(13, 21 + b, 1, 3, "#ffffff");
      p(10, 24 + b, 4, 2, shade(a.topColor, -0.15));
    }
    if (a.top === "suit") {
      p(10, 20 + b, 4, 4, "#ffffff");
      p(11, 21 + b, 2, 4, "#e0566a");
    }
    if (a.top === "dress") {
      p(10, 20 + b, 4, 1, "#ffffff");
      p(11, 23 + b, 2, 1, shade(a.topColor, 0.35));
    }
  } else if (a.top === "hoodie") p(9, 20 + b, 6, 2, shade(a.topColor, -0.18));
  // 긴 머리 뒷모습은 몸을 덮어요
  if (back && a.hair === "long") {
    p(3, 14 + b, 18, 11, hc);
    p(4, 25 + b, 16, 1, hc);
    p(4, 25 + b, 16, 1, hd);
  }

  // 머리(피부): 큰 둥근 얼굴 + 아래쪽 은은한 음영
  ell(12, HCY, 10, 9, skin);
  ell(12, HCY, 10, 9, skinS, (x, y) => y >= HCY + 6 || (x - 12 + (y - HCY) > 13));
  if (!back) {
    // 눈: 크고 또렷하게, 하이라이트로 반짝
    const e = (x: number) => {
      const y0 = 12 + b;
      if (a.eyes === "dot") {
        p(x, y0 + 1, 1, 2, DARK);
        p(x + 1, y0, 1, 4, DARK);
        p(x + 2, y0 + 1, 1, 2, DARK);
        p(x + 1, y0 + 1, 1, 1, "#ffffff");
      }
      if (a.eyes === "smile") {
        p(x, y0 + 3, 1, 1, DARK);
        p(x + 1, y0 + 2, 2, 1, DARK);
        p(x + 3, y0 + 3, 1, 1, DARK);
      }
      if (a.eyes === "sparkle") {
        p(x, y0 + 1, 4, 4, "#5a3a48");
        p(x + 1, y0, 2, 5, "#5a3a48");
        p(x + 1, y0 + 2, 2, 2, "#b87a96");
        p(x + 1, y0 + 1, 1, 1, "#ffffff");
        p(x + 2, y0 + 3, 1, 1, "#ffffff");
      }
      if (a.eyes === "sleepy") {
        p(x, y0 + 3, 3, 1, DARK);
        p(x - 1, y0 + 2, 1, 1, DARK);
        p(x + 3, y0 + 2, 1, 1, DARK);
      }
    };
    e(6 + lk);
    e(14 + lk);
    p(4 + lk, 17 + b, 3, 1, "#ff9fb2");
    p(16 + lk, 17 + b, 3, 1, "#ff9fb2");
    p(10 + lk, 18 + b, 3, 1, "#c8606a");
    p(11 + lk, 19 + b, 1, 1, shade("#c8606a", 0.2));
  }

  // 머리카락
  if (back) {
    ell(12, HCY - 0.5, 10.9, 9.9, hc);
    ell(12, HCY - 0.5, 10.9, 9.9, hd, (_x, y) => y >= HCY + 5);
    p(7, 4 + b, 6, 1, hl);
    if (a.hair === "bob") p(2, 11 + b, 20, 7, hc);
    if (a.accessory === "glasses") p(18, 12 + b, 4, 1, DARK);
  } else {
    // 앞머리 경계선: x마다 머리카락이 내려오는 깊이
    const line = (x: number): number => {
      const bump = x % 6 < 3 ? 0 : 1;
      switch (a.hair) {
        case "short": return 6 + (x < 8 ? 3 : x < 13 ? 2 : 1) + bump;
        case "spiky": return 6 + ((x >> 1) % 2 === 0 ? 2 : 1);
        case "bun": return 6 + (x >= 10 && x <= 13 ? 0 : 2) + bump;
        default: return 7 + (x >= 10 && x <= 12 ? 0 : 2) + bump; // bob, long: 가운데 가르마
      }
    };
    ell(12, HCY - 0.5, 10.9, 9.9, hc, (x, y) => y < 2 + b + line(x) - 2);
    for (let x = 1; x <= 23; x++) {
      const yy = 2 + b + line(x) - 3;
      if (yy > 0) {
        const inside = ((x + 0.5 - 12) / 10.9) ** 2 + ((yy + 0.5 - (HCY - 0.5)) / 9.9) ** 2 <= 1;
        if (inside) p(x, yy, 1, 1, hd);
      }
    }
    p(6, 4 + b, 5, 1, hl);
    p(7, 5 + b, 2, 1, hl);
    // 옆머리
    const side = a.hair === "long" ? 15 : a.hair === "bob" ? 8 : 3;
    p(1, 8 + b, 3, side, hc);
    p(20, 8 + b, 3, side, hc);
    p(1, 8 + b + side - 1, 3, 1, hd);
    p(20, 8 + b + side - 1, 3, 1, hd);
    if (a.hair === "long") {
      p(1, 8 + b + side - 3, 3, 2, hd);
      p(20, 8 + b + side - 3, 3, 2, hd);
    }
  }
  if (a.hair === "spiky") for (const x of [4, 8, 12, 16, 19]) {
    p(x, 0 + b, 3, 2, hc);
    p(x + 1, 0 + b, 1, 1, hl);
  }
  if (a.hair === "bun") {
    ell(12, 1.5 + b, 3.6, 3, hc);
    p(10, 0 + b, 2, 1, hl);
    p(9, 3 + b, 6, 1, hd);
  }

  // 액세서리
  if (a.accessory === "glasses" && !back) {
    const G = "#7a4a5a";
    for (const x of [5 + lk, 13 + lk]) {
      p(x, 11 + b, 6, 1, G);
      p(x, 16 + b, 6, 1, G);
      p(x, 11 + b, 1, 6, G);
      p(x + 5, 11 + b, 1, 6, G);
    }
    p(11 + lk, 13 + b, 2, 1, G);
  }
  if (a.accessory === "hat") {
    ell(12, HCY - 0.5, 11, 10, ACCENT, (_x, y) => y < 7 + b);
    p(2, 7 + b, 20, 1, shade(ACCENT, -0.18));
    p(6, 3 + b, 6, 1, shade(ACCENT, 0.4));
    p(10, 0 + b, 4, 2, "#ffffff");
    if (!back) p(1, 8 + b, 22, 1, shade(ACCENT, -0.32));
  }
  if (a.accessory === "headphones") {
    ell(12, HCY - 0.5, 11.2, 10.4, "#4a4258", (x, y) => y < 10 + b && ((x + 0.5 - 12) / 9.6) ** 2 + ((y + 0.5 - HCY + 0.5) / 8.7) ** 2 > 1);
    p(0, 10 + b, 3, 6, ACCENT);
    p(21, 10 + b, 3, 6, ACCENT);
    p(0, 10 + b, 1, 6, shade(ACCENT, 0.35));
  }
}

function outline(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * 4 + 3]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (alpha(x, y) > 0) continue;
      // 프레임 경계를 넘어 외곽선이 번지지 않게
      const fx = x % FRAME_W;
      const fy = y % FRAME_H;
      const n =
        (fx > 0 && alpha(x - 1, y)) || (fx < FRAME_W - 1 && alpha(x + 1, y)) || (fy > 0 && alpha(x, y - 1)) || (fy < FRAME_H - 1 && alpha(x, y + 1));
      if (n) {
        const i = (y * w + x) * 4;
        out[i] = OUTLINE[0];
        out[i + 1] = OUTLINE[1];
        out[i + 2] = OUTLINE[2];
        out[i + 3] = 255;
      }
    }
  img.data.set(out);
  ctx.putImageData(img, 0, 0);
}

const cache = new Map<string, HTMLCanvasElement>();

/** 미니미 설정으로 스프라이트 시트 캔버스를 만들어요(같은 설정은 캐시). */
export function buildAvatarSheet(a: AvatarConfig): HTMLCanvasElement {
  const key = JSON.stringify(a);
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = FRAME_W * FRAMES;
  c.height = FRAME_H * DIR_ROWS.length;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  for (let f = 0; f < FRAMES; f++) {
    for (const [row, dir] of DIR_ROWS.entries()) {
      if (dir === "right" || dir === "left") continue; // 반전으로 만들어요
      const ox = f * FRAME_W;
      const oy = row * FRAME_H;
      const p: Px = (x, y, w, h, col) => {
        // 프레임 밖으로 넘치지 않게 자르기
        const x0 = Math.max(0, x);
        const y0 = Math.max(0, y);
        const x1 = Math.min(FRAME_W, x + w);
        const y1 = Math.min(FRAME_H, y + h);
        if (x1 <= x0 || y1 <= y0) return;
        ctx.fillStyle = col;
        ctx.fillRect(ox + x0, oy + y0, x1 - x0, y1 - y0);
      };
      drawFront(p, a, f, dir === "up");
    }
  }
  outline(ctx, c.width, c.height);
  // SE(right) = SW(down) 좌우 반전, NW(left) = NE(up) 좌우 반전
  for (const [from, to] of [
    ["down", "right"],
    ["up", "left"],
  ] as const) {
    const src = DIR_ROWS.indexOf(from);
    const dst = DIR_ROWS.indexOf(to);
    for (let f = 0; f < FRAMES; f++) {
      ctx.save();
      ctx.translate((f + 1) * FRAME_W, dst * FRAME_H);
      ctx.scale(-1, 1);
      ctx.drawImage(c, f * FRAME_W, src * FRAME_H, FRAME_W, FRAME_H, 0, 0, FRAME_W, FRAME_H);
      ctx.restore();
    }
  }
  if (cache.size > 64) cache.clear();
  cache.set(key, c);
  return c;
}
