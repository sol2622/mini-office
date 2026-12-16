import { HELD_LABEL, MENU_PRICE } from "../shared/protocol";

export function FoodPicker({
  open,
  kind,
  staffName,
  onBuy,
  onClose,
}: {
  open: boolean;
  kind: "icecream" | "hotdog" | null;
  staffName: string | null;
  onBuy: (kind: "icecream" | "hotdog") => void;
  onClose: () => void;
}) {
  if (!open || !kind) return null;
  const icon = kind === "icecream" ? "🍦" : "🌭";
  const label = HELD_LABEL[kind];
  return (
    <div className="coffee-picker-backdrop" role="presentation" data-testid="food-picker" onClick={onClose}>
      <div
        className="coffee-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="food-picker-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="food-picker-title">
          {icon} {label}
        </h2>
        <p>
          {staffName ? `${staffName} 직원에게 받아요` : "직접 사요"} · {MENU_PRICE}원
        </p>
        <div className="coffee-picker-actions">
          <button type="button" className="btn btn-primary" data-testid="food-buy" onClick={() => onBuy(kind)}>
            {icon} {staffName ? "주문" : "사기"} · {MENU_PRICE}원
          </button>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            취소
          </button>
        </div>
      </div>
    </div>
  );
}
