import { HELD_LABEL, type HeldKind } from "../shared/protocol";

export function CoffeePicker({
  open,
  onPick,
  onClose,
}: {
  open: boolean;
  onPick: (kind: HeldKind) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="coffee-picker-backdrop" role="presentation" data-testid="coffee-picker" onClick={onClose}>
      <div
        className="coffee-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="coffee-picker-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="coffee-picker-title">커피 뽑기</h2>
        <p>어떤 커피를 내릴까요? 핫바에 넣고 들고 다닐 수 있어요.</p>
        <div className="coffee-picker-actions">
          <button type="button" className="btn btn-primary" data-testid="coffee-americano" onClick={() => onPick("americano")}>
            ☕ {HELD_LABEL.americano}
          </button>
          <button type="button" className="btn btn-primary" data-testid="coffee-iced" onClick={() => onPick("iced")}>
            🥤 {HELD_LABEL.iced}
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
