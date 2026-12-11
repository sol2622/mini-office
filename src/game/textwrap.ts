// 한국어 단어 단위 줄바꿈(CSS word-break: keep-all 처럼).
// 공백 기준 단어를 통째로 다음 줄로 넘기고, 한 줄보다 긴 단어만 글자 단위로 잘라요.

export type Measure = (s: string) => number;

/** 측정용 캔버스 컨텍스트로 글자 폭을 재는 함수를 만들어요. */
export function canvasMeasure(font: string): Measure {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = font;
  const cache = new Map<string, number>();
  return (s) => {
    let w = cache.get(s);
    if (w === undefined) {
      w = ctx.measureText(s).width;
      if (cache.size > 2000) cache.clear();
      cache.set(s, w);
    }
    return w;
  };
}

/**
 * text를 maxWidth 안에 들어가게 줄로 나눠요. maxLines를 넘으면 마지막 줄 끝을 "…"로 줄여요.
 * 줄바꿈 문자(\n)는 그대로 줄바꿈으로 써요.
 */
export function wrapWords(text: string, maxWidth: number, measure: Measure, maxLines = Infinity): string[] {
  const lines: string[] = [];
  const pushLong = (word: string, cur: string): string => {
    // 한 줄보다 긴 단어: 글자 단위로 채우고 넘기기
    let line = cur;
    for (const ch of Array.from(word)) {
      if (line && measure(line + ch) > maxWidth) {
        lines.push(line);
        line = ch;
      } else line += ch;
    }
    return line;
  };
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (measure(cand) <= maxWidth) {
        line = cand;
        continue;
      }
      if (measure(w) <= maxWidth) {
        if (line) lines.push(line);
        line = w;
      } else {
        line = pushLong(w, line ? `${line} ` : "");
      }
    }
    lines.push(line);
  }
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    let last = cut[maxLines - 1];
    while (last && measure(`${last}…`) > maxWidth) last = Array.from(last).slice(0, -1).join("");
    cut[maxLines - 1] = `${last.trimEnd()}…`;
    return cut;
  }
  return lines;
}
