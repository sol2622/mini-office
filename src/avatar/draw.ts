// 미니미를 파츠(피부/헤어/눈/상의/하의/신발/액세서리)별로 겹쳐 그려서 스프라이트 시트를 만들어요.
// 시트 레이아웃: 프레임 24x32px, 가로 4프레임(서기, 왼발, 오른발, 앉기) x 세로 4방향(down, left, right, up).
// 아이소메트릭 방향: down=SW(앞모습, 화면 왼쪽 아래), right=SE(앞모습, 오른쪽 아래),
//                    up=NE(뒷모습, 오른쪽 위), left=NW(뒷모습, 왼쪽 위).
// SW 앞모습과 NE 뒷모습을 그리고, SE·NW는 좌우 반전해서 만들어요.
// 나중에 그린 PNG로 바꾸고 싶으면 같은 레이아웃의 시트를 만들어 manifest에서 연결하면 돼요.
import { SKIN_TONES, type AvatarConfig } from "../shared/avatar";
import type { Dir } from "../shared/protocol";

export const FRAME_W = 24;
export const FRAME_H = 32;
export const FRAMES = 3;
/** 걷기 칸 다음의 앉은 자세. 서기·걷기 프레임은 그대로예요. */
export const SIT_FRAME = 3;
export const DIR_ROWS: Dir[] = ["down", "left", "right", "up"];
/** 걷기 사이클: 서기 → 왼발 → 서기 → 오른발 */
export const WALK_CYCLE = [0, 1, 0, 2];

const OUTLINE = [42, 31, 46];
const ACCENT = "#ff6f91";
const DARK = "#2b2b3a";

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

type Px = (x: number, y: number, w: number, h: number, c: string) => void;

/** back=false: SW(왼쪽 아래를 보는 3/4 앞모습), back=true: NE(오른쪽 위를 보는 3/4 뒷모습) */
function drawFront(p: Px, a: AvatarConfig, frame: number, back: boolean) {
  const lk = back ? 0 : -2; // 얼굴을 화면 왼쪽으로 살짝 돌려요
  const skin = SKIN_TONES[a.skin];
  const b = frame === 0 ? 0 : 1; // 걸을 때 몸이 살짝 들썩
  const lLift = frame === 1 ? 1 : 0;
  const rLift = frame === 2 ? 1 : 0;
  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;

  // 다리 + 신발
  const leg = (x: number, lift: number) => {
    p(x, 24, 3, 5 - lift, legColor);
    if (a.bottom === "shorts" && a.top !== "dress") p(x, 24, 3, 2, a.bottomColor);
    const sy = 29 - lift;
    if (a.shoes === "boots") p(x - 1, sy - 2, 4, 4, a.shoeColor);
    else {
      p(x - 1, sy, 4, 2, a.shoeColor);
      p(x - 1, sy + 1, 4, 1, shade(a.shoeColor, -0.25));
    }
  };
  leg(8, lLift);
  leg(13, rLift);

  // 하의(치마) / 원피스 치마
  if (a.top === "dress") {
    p(7, 23 + b, 10, 3, a.topColor);
    p(6, 26 + b, 12, 1, shade(a.topColor, -0.15));
  } else if (a.bottom === "skirt") {
    p(7, 23 + b, 10, 2, a.bottomColor);
    p(6, 25 + b, 12, 2, a.bottomColor);
    p(6, 26 + b, 12, 1, shade(a.bottomColor, -0.2));
  } else {
    p(7, 23 + b, 10, 1, shade(a.bottomColor, -0.2)); // 허리
  }

  // 팔
  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number, dy: number) => {
    p(x, 17 + b + dy, 2, 6, skin);
    p(x, 17 + b + dy, 2, longSleeve ? 5 : 2, shade(a.topColor, -0.1));
  };
  arm(5, frame === 1 ? -1 : frame === 2 ? 1 : 0);
  arm(17, frame === 1 ? 1 : frame === 2 ? -1 : 0);

  // 상의
  p(7, 16 + b, 10, 8, a.topColor);
  p(7, 22 + b, 10, 1, shade(a.topColor, -0.12));
  if (!back) {
    if (a.top === "tshirt") p(10, 16 + b, 4, 1, skin);
    if (a.top === "hoodie") {
      p(7, 16 + b, 10, 1, shade(a.topColor, -0.2));
      p(10, 17 + b, 1, 3, "#ffffff");
      p(13, 17 + b, 1, 3, "#ffffff");
      p(9, 20 + b, 6, 2, shade(a.topColor, -0.15));
    }
    if (a.top === "suit") {
      p(10, 16 + b, 4, 5, "#ffffff");
      p(11, 17 + b, 2, 5, "#d84a5a");
      p(9, 22 + b, 1, 1, shade(a.topColor, 0.4));
      p(14, 22 + b, 1, 1, shade(a.topColor, 0.4));
    }
    if (a.top === "dress") p(10, 16 + b, 4, 1, "#ffffff");
  } else if (a.top === "hoodie") {
    p(8, 16 + b, 8, 3, shade(a.topColor, -0.18));
  }

  // 머리
  const hb = b;
  p(5, 2 + hb, 14, 14, skin);
  p(4, 3 + hb, 16, 12, skin);
  if (!back) {
    // 눈
    const e = (x: number) => {
      if (a.eyes === "dot") p(x, 9 + hb, 2, 2, DARK);
      if (a.eyes === "smile") {
        p(x - 1, 10 + hb, 1, 1, DARK);
        p(x, 9 + hb, 2, 1, DARK);
        p(x + 2, 10 + hb, 1, 1, DARK);
      }
      if (a.eyes === "sparkle") {
        p(x, 8 + hb, 2, 3, DARK);
        p(x, 8 + hb, 1, 1, "#ffffff");
      }
      if (a.eyes === "sleepy") p(x - 1, 10 + hb, 3, 1, DARK);
    };
    e(8 + lk);
    e(14 + lk);
    p(5, 12 + hb, 2, 1, "#ff9aa8");
    p(14, 12 + hb, 2, 1, "#ff9aa8");
    p(11 + lk, 13 + hb, 2, 1, "#c0605a");
  }

  // 헤어
  const hc = a.hairColor;
  const hd = shade(hc, -0.2);
  if (back) {
    p(5, 1 + hb, 14, 14, hc);
    p(4, 2 + hb, 16, 12, hc);
    if (a.hair === "long") p(4, 12 + hb, 16, 9, hc);
    if (a.hair === "bob") p(3, 5 + hb, 18, 10, hc);
    p(5, 13 + hb, 14, 1, hd);
    // 3/4 뒷모습: 오른쪽 볼과 귀가 살짝 보여요
    if (a.hair !== "long" && a.hair !== "bob") {
      p(18, 7 + hb, 2, 6, skin);
      p(19, 9 + hb, 1, 2, shade(skin, -0.12));
    }
    if (a.accessory === "glasses") p(17, 9 + hb, 3, 1, DARK);
  } else {
    p(5, 1 + hb, 14, 2, hc);
    p(4, 2 + hb, 16, 4, hc);
    p(4, 6 + hb, 4, 1, hc);
    p(10, 6 + hb, 5, 1, hc);
    p(17, 6 + hb, 3, 1, hc);
    p(5, 5 + hb, 14, 1, hd);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      p(4, 6 + hb, 2, 4, hc);
      p(18, 6 + hb, 2, 4, hc);
    }
    if (a.hair === "bob") {
      p(3, 5 + hb, 3, 10, hc);
      p(18, 5 + hb, 3, 10, hc);
    }
    if (a.hair === "long") {
      p(3, 5 + hb, 3, 17, hc);
      p(18, 5 + hb, 3, 17, hc);
      p(3, 20 + hb, 3, 2, hd);
      p(18, 20 + hb, 3, 2, hd);
    }
  }
  if (a.hair === "spiky") for (const x of [5, 8, 11, 14, 17]) p(x, 0 + hb, 2, 2, hc);
  if (a.hair === "bun") {
    p(9, 0 + hb, 6, 2, hc);
    p(10, 0 + hb, 4, 1, hd);
  }

  // 액세서리
  if (a.accessory === "glasses" && !back) {
    for (const x of [7 + lk, 13 + lk]) {
      p(x, 8 + hb, 4, 1, DARK);
      p(x, 11 + hb, 4, 1, DARK);
      p(x, 8 + hb, 1, 4, DARK);
      p(x + 3, 8 + hb, 1, 4, DARK);
    }
    p(11 + lk, 9 + hb, 2, 1, DARK);
  }
  if (a.accessory === "hat") {
    p(4, 0 + hb, 16, 5, ACCENT);
    p(5, 2 + hb, 14, 1, shade(ACCENT, 0.3));
    if (!back) p(3, 5 + hb, 18, 1, shade(ACCENT, -0.25));
  }
  if (a.accessory === "headphones") {
    p(5, 0 + hb, 14, 2, "#3a3a4a");
    p(2, 8 + hb, 3, 5, ACCENT);
    p(19, 8 + hb, 3, 5, ACCENT);
  }
}

/** 같은 파츠로 그린 앉은 자세. 머리는 서 있을 때와 같고, 다리는 접혀 있어요. */
function drawSit(p: Px, a: AvatarConfig, back: boolean) {
  const lk = back ? 0 : -2;
  const skin = SKIN_TONES[a.skin];
  const hb = 0;
  const legColor = a.bottom === "pants" && a.top !== "dress" ? a.bottomColor : skin;
  const shoe = (x: number, y: number) => {
    if (a.shoes === "boots") p(x, y - 2, 4, 4, a.shoeColor);
    else {
      p(x, y, 4, 2, a.shoeColor);
      p(x, y + 1, 4, 1, shade(a.shoeColor, -0.25));
    }
  };

  // 정강이·신발은 무릎 뒤에
  if (!back) {
    p(7, 26, 3, 4, legColor);
    p(14, 26, 3, 4, legColor);
    shoe(6, 29);
    shoe(13, 29);
  } else {
    shoe(3, 28);
    shoe(17, 28);
  }

  const longSleeve = a.top === "hoodie" || a.top === "suit";
  const arm = (x: number) => {
    p(x, 18, 2, 4, skin);
    p(x, 18, 2, longSleeve ? 4 : 2, shade(a.topColor, -0.1));
  };
  arm(5);
  arm(17);

  p(7, 16, 10, 7, a.topColor);
  p(7, 22, 10, 1, shade(a.topColor, -0.12));
  if (!back) {
    if (a.top === "tshirt") p(10, 16, 4, 1, skin);
    if (a.top === "hoodie") {
      p(7, 16, 10, 1, shade(a.topColor, -0.2));
      p(10, 17, 1, 3, "#ffffff");
      p(13, 17, 1, 3, "#ffffff");
      p(9, 20, 6, 2, shade(a.topColor, -0.15));
    }
    if (a.top === "suit") {
      p(10, 16, 4, 5, "#ffffff");
      p(11, 17, 2, 5, "#d84a5a");
      p(9, 22, 1, 1, shade(a.topColor, 0.4));
      p(14, 22, 1, 1, shade(a.topColor, 0.4));
    }
    if (a.top === "dress") p(10, 16, 4, 1, "#ffffff");
  } else if (a.top === "hoodie") {
    p(8, 16, 8, 3, shade(a.topColor, -0.18));
  }

  // 허벅지·치마는 몸 앞에 펼쳐져요
  if (!back) {
    if (a.top === "dress") {
      p(5, 21, 14, 5, a.topColor);
      p(5, 25, 14, 1, shade(a.topColor, -0.15));
    } else if (a.bottom === "skirt") {
      p(5, 21, 14, 5, a.bottomColor);
      p(5, 25, 14, 1, shade(a.bottomColor, -0.2));
    } else {
      p(6, 21, 12, 5, legColor);
      if (a.bottom === "shorts") p(6, 21, 12, 2, a.bottomColor);
      p(6, 22, 12, 1, shade(legColor, -0.18));
    }
    p(6, 23, 2, 2, skin);
    p(16, 23, 2, 2, skin);
  } else if (a.top === "dress") {
    p(6, 22, 12, 4, a.topColor);
  } else if (a.bottom === "skirt") {
    p(6, 22, 12, 4, a.bottomColor);
  } else {
    p(6, 22, 12, 4, legColor);
    if (a.bottom === "shorts") p(6, 22, 12, 2, a.bottomColor);
  }

  p(5, 2 + hb, 14, 14, skin);
  p(4, 3 + hb, 16, 12, skin);
  if (!back) {
    const e = (x: number) => {
      if (a.eyes === "dot") p(x, 9 + hb, 2, 2, DARK);
      if (a.eyes === "smile") {
        p(x - 1, 10 + hb, 1, 1, DARK);
        p(x, 9 + hb, 2, 1, DARK);
        p(x + 2, 10 + hb, 1, 1, DARK);
      }
      if (a.eyes === "sparkle") {
        p(x, 8 + hb, 2, 3, DARK);
        p(x, 8 + hb, 1, 1, "#ffffff");
      }
      if (a.eyes === "sleepy") p(x - 1, 10 + hb, 3, 1, DARK);
    };
    e(8 + lk);
    e(14 + lk);
    p(5, 12 + hb, 2, 1, "#ff9aa8");
    p(14, 12 + hb, 2, 1, "#ff9aa8");
    p(11 + lk, 13 + hb, 2, 1, "#c0605a");
  }

  const hc = a.hairColor;
  const hd = shade(hc, -0.2);
  if (back) {
    p(5, 1 + hb, 14, 14, hc);
    p(4, 2 + hb, 16, 12, hc);
    if (a.hair === "long") p(4, 12 + hb, 16, 8, hc);
    if (a.hair === "bob") p(3, 5 + hb, 18, 10, hc);
    p(5, 13 + hb, 14, 1, hd);
    if (a.hair !== "long" && a.hair !== "bob") {
      p(18, 7 + hb, 2, 6, skin);
      p(19, 9 + hb, 1, 2, shade(skin, -0.12));
    }
    if (a.accessory === "glasses") p(17, 9 + hb, 3, 1, DARK);
  } else {
    p(5, 1 + hb, 14, 2, hc);
    p(4, 2 + hb, 16, 4, hc);
    p(4, 6 + hb, 4, 1, hc);
    p(10, 6 + hb, 5, 1, hc);
    p(17, 6 + hb, 3, 1, hc);
    p(5, 5 + hb, 14, 1, hd);
    if (a.hair === "short" || a.hair === "spiky" || a.hair === "bun") {
      p(4, 6 + hb, 2, 4, hc);
      p(18, 6 + hb, 2, 4, hc);
    }
    if (a.hair === "bob") {
      p(3, 5 + hb, 3, 10, hc);
      p(18, 5 + hb, 3, 10, hc);
    }
    if (a.hair === "long") {
      p(3, 5 + hb, 3, 14, hc);
      p(18, 5 + hb, 3, 14, hc);
      p(3, 17 + hb, 3, 2, hd);
      p(18, 17 + hb, 3, 2, hd);
    }
  }
  if (a.hair === "spiky") for (const x of [5, 8, 11, 14, 17]) p(x, 0 + hb, 2, 2, hc);
  if (a.hair === "bun") {
    p(9, 0 + hb, 6, 2, hc);
    p(10, 0 + hb, 4, 1, hd);
  }

  if (a.accessory === "glasses" && !back) {
    for (const x of [7 + lk, 13 + lk]) {
      p(x, 8 + hb, 4, 1, DARK);
      p(x, 11 + hb, 4, 1, DARK);
      p(x, 8 + hb, 1, 4, DARK);
      p(x + 3, 8 + hb, 1, 4, DARK);
    }
    p(11 + lk, 9 + hb, 2, 1, DARK);
  }
  if (a.accessory === "hat") {
    p(4, 0 + hb, 16, 5, ACCENT);
    p(5, 2 + hb, 14, 1, shade(ACCENT, 0.3));
    if (!back) p(3, 5 + hb, 18, 1, shade(ACCENT, -0.25));
  }
  if (a.accessory === "headphones") {
    p(5, 0 + hb, 14, 2, "#3a3a4a");
    p(2, 8 + hb, 3, 5, ACCENT);
    p(19, 8 + hb, 3, 5, ACCENT);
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
  c.width = FRAME_W * (SIT_FRAME + 1);
  c.height = FRAME_H * DIR_ROWS.length;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const paint = (ox: number, oy: number): Px => (x, y, w, h, col) => {
    // 프레임 밖으로 넘치지 않게 자르기
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(FRAME_W, x + w);
    const y1 = Math.min(FRAME_H, y + h);
    if (x1 <= x0 || y1 <= y0) return;
    ctx.fillStyle = col;
    ctx.fillRect(ox + x0, oy + y0, x1 - x0, y1 - y0);
  };
  for (let f = 0; f < FRAMES; f++) {
    for (const [row, dir] of DIR_ROWS.entries()) {
      if (dir === "right" || dir === "left") continue; // 반전으로 만들어요
      drawFront(paint(f * FRAME_W, row * FRAME_H), a, f, dir === "up");
    }
  }
  for (const [row, dir] of DIR_ROWS.entries()) {
    if (dir === "right" || dir === "left") continue;
    drawSit(paint(SIT_FRAME * FRAME_W, row * FRAME_H), a, dir === "up");
  }
  outline(ctx, c.width, c.height);
  // SE(right) = SW(down) 좌우 반전, NW(left) = NE(up) 좌우 반전
  for (const [from, to] of [
    ["down", "right"],
    ["up", "left"],
  ] as const) {
    const src = DIR_ROWS.indexOf(from);
    const dst = DIR_ROWS.indexOf(to);
    for (let f = 0; f <= SIT_FRAME; f++) {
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
