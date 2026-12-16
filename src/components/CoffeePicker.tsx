import { HELD_LABEL, MENU_PRICE, type CoffeeKind } from "../shared/protocol";

export function CoffeePicker({
  open,
  staffName,
  onPick,
  onClose,
}: {
  open: boolean;
  /** 다른 직원이 근무 중이면 그 이름. 없으면 셀프. */
  staffName: string | null;
  onPick: (kind: CoffeeKind) => void;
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
        <h2 id="coffee-picker-title">{staffName ? "커피 주문" : "커피 뽑기"}</h2>
        <p>
          {staffName ? `${staffName} 직원에게 받아요` : "직접 내려요"} · {MENU_PRICE}원.
          마시면 5분 동안 이동 속도가 5% 올라요.
        </p>
        <div className="coffee-picker-actions">
          <button type="button" className="btn btn-primary" data-testid="coffee-americano" onClick={() => onPick("americano")}>
            ☕ {HELD_LABEL.americano} · {MENU_PRICE}원
          </button>
          <button type="button" className="btn btn-primary" data-testid="coffee-iced" onClick={() => onPick("iced")}>
            🥤 {HELD_LABEL.iced} · {MENU_PRICE}원
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
