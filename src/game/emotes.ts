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

const MAPS: Record<Emote, string[]> = {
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
  clap: [
    "y...y...y..",
    ".y..y..y...",
    "...........",
    "..kk.kk....",
    ".kssksskk..",
    ".kssksssk..",
    ".kssksssk..",
    "..ksssssk..",
    "...kssssk..",
    "....kkkk...",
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

const cache = new Map<Emote, HTMLCanvasElement>();
export function emoteCanvas(e: Emote): HTMLCanvasElement {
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
