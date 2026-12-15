// 화면 점검(터치 타깃 44px, 이름 없는 버튼, 글자 대비, 포커스 표시). scripts/mobile-shots.mjs가 불러 써요.
export function auditPage(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const visible = (e) => {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || cs.pointerEvents === "none") return false;
      const r = e.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return false;
      if (r.right <= 0 || r.bottom <= 0 || r.left >= vw || r.top >= vh) return false;
      for (let p = e; p; p = p.parentElement) if (p.hidden || getComputedStyle(p).visibility === "hidden") return false;
      return true;
    };
    const label = (e) => (e.getAttribute("data-testid") || e.className || e.tagName) + ":" + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height);
    const targets = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=radio], [role=tab]")].filter(visible);
    const small = targets.filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width < 43.5 || r.height < 43.5;
    }).map(label);
    const name = (e) => (e.getAttribute("aria-label") || e.getAttribute("title") || e.innerText || e.textContent || "").trim() || (e.id && document.querySelector("label[for='" + e.id + "']")?.textContent?.trim()) || e.getAttribute("aria-labelledby");
    const unnamed = targets.filter((e) => !name(e) && !e.closest("label")).map(label);
    // 보이는 글자가 접근 가능한 이름에 들어 있는지
    const mismatch = targets.filter((e) => {
      const al = e.getAttribute("aria-label");
      const t = (e.innerText || "").replace(/[^0-9A-Za-z가-힣]/g, "");
      return al && t && !al.replace(/[^0-9A-Za-z가-힣]/g, "").includes(t);
    }).map(label);
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
    const over = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 });
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const bgOf = (e) => { const stack = []; for (let p = e; p; p = p.parentElement) { const c = parse(getComputedStyle(p).backgroundColor); if (c && c.a > 0) stack.push(c); if (c && c.a >= 1) break; } let b = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) b = over(c, b); return b; };
    const low = [];
    for (const e of document.querySelectorAll("body *")) {
      if (!visible(e) || e.tagName === "CANVAS") continue;
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!own) continue;
      if (e.closest("[disabled], .locked, [aria-disabled=true]")) continue;
      const cs = getComputedStyle(e);
      let op = 1;
      for (let p = e; p; p = p.parentElement) op *= Number(getComputedStyle(p).opacity);
      if (op < 0.99) continue;
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgOf(e);
      const f = over(fg, bg);
      const L1 = lum(f), L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && Number(cs.fontWeight) >= 700);
      if (ratio < (big ? 3 : 4.5)) low.push((e.className || e.tagName) + " " + ratio.toFixed(2) + " " + cs.color + " " + (e.textContent || "").trim().slice(0, 12));
    }
    return { small, unnamed, mismatch, low: [...new Set(low)] };
  });
}
