// 그래픽 품질(하/중/상) 선택 메뉴. 고르면 바로 적용되고 이 브라우저에 저장돼요.
import { useEffect, useRef, useState } from "react";
import { QUALITIES, QUALITY_DESC, QUALITY_LABEL, type Quality } from "../game/quality";

export function QualityMenu({ quality, source, reasons, onPick, onAuto }: { quality: Quality; source: "saved" | "auto"; reasons: string[]; onPick: (q: Quality) => void; onAuto: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="quality" ref={box}>
      <button className="btn btn-ghost" data-testid="quality-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)} title="그래픽 품질">
        <span aria-hidden>🎨</span>
        <span className="hide-compact"> 화질 </span>
        <b data-testid="quality-current">{QUALITY_LABEL[quality]}</b>
      </button>
      {open && (
        <div className="quality-pop card" data-testid="quality-pop" role="group" aria-label="그래픽 품질">
          <div className="quality-opts" role="radiogroup" aria-label="그래픽 품질">
            {QUALITIES.map((q) => (
              <button key={q} role="radio" aria-checked={q === quality} className={q === quality ? "quality-opt on" : "quality-opt"} data-testid={`quality-${q}`} onClick={() => onPick(q)}>
                <b>{QUALITY_LABEL[q]}</b>
                <span>{QUALITY_DESC[q]}</span>
              </button>
            ))}
          </div>
          <p className="quality-note" data-testid="quality-note">
            {source === "auto" ? `자동: 이 기기는 '${QUALITY_LABEL[quality]}'로 정했어요 (${reasons.join(", ")}).` : "직접 고른 설정이에요."}
          </p>
          {source === "saved" && (
            <button className="btn btn-ghost" data-testid="quality-auto" onClick={onAuto}>
              자동으로 되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
