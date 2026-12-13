// 핫바 아이템 그림(픽셀맵을 코드로 그려요, 외부 이미지 없음). 손에 든 모습·핫바 칸 아이콘이 같은 그림을 써요.
import type { ItemKind } from "../shared/protocol";

const PALETTE: Record<string, string> = {
  k: "#2a1f2e", // 외곽선
  g: "#d9d9e3", // 뚜껑
  w: "#ffffff", // 컵
  b: "#a8683a", // 컵 슬리브
  c: "#6b3f22", // 커피
};

const MAPS: Record<ItemKind, string[]> = {
  coffee: [
    "..kkkkkk..",
    ".kggggggk.",
    ".kkkkkkkk.",
    "..kwwwwk..",
    "..kbbbbk..",
    "..kbwwbk..",
    "..kbbbbk..",
    "..kwwwwk..",
    "...kwwk...",
    "...kkkk...",
  ],
};

export const ITEM_W = 10;
export const ITEM_H = 10;

/** 한 칸을 px 픽셀로 그린 캔버스 */
export function itemCanvas(kind: ItemKind, px = 1): HTMLCanvasElement {
  const map = MAPS[kind];
  const c = document.createElement("canvas");
  c.width = ITEM_W * px;
  c.height = ITEM_H * px;
  const g = c.getContext("2d")!;
  map.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const col = PALETTE[row[x]];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x * px, y * px, px, px);
    }
  });
  return c;
}

const urlCache = new Map<string, string>();
/** 핫바 아이콘용 data URL(한 번만 만들어 재사용) */
export function itemIconUrl(kind: ItemKind, px = 4): string {
  const key = `${kind}|${px}`;
  let u = urlCache.get(key);
  if (!u) {
    u = itemCanvas(kind, px).toDataURL("image/png");
    urlCache.set(key, u);
  }
  return u;
}
