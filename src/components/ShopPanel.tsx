import { SHOP_SHOES } from "../storage";

export function ShopPanel({
  open,
  coins,
  hasShoes,
  onBuyShoes,
  onClose,
}: {
  open: boolean;
  coins: number;
  hasShoes: boolean;
  onBuyShoes: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const canBuy = !hasShoes && coins >= SHOP_SHOES.price;
  return (
    <div className="shop-backdrop" role="presentation" data-testid="shop-panel" onClick={onClose}>
      <div className="shop-panel" role="dialog" aria-modal="true" aria-labelledby="shop-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="shop-title">광장 상점</h2>
        <p className="shop-coins">보유 금액: <b>{coins}</b>원</p>
        <div className="shop-item">
          <div className="shop-item-icon" aria-hidden>
            👟
          </div>
          <div className="shop-item-body">
            <b>{SHOP_SHOES.name}</b>
            <span>{SHOP_SHOES.desc}</span>
            <em>{SHOP_SHOES.price}원</em>
          </div>
          <button type="button" className="btn btn-primary" disabled={!canBuy && !hasShoes} data-testid="buy-shoes" onClick={onBuyShoes}>
            {hasShoes ? "보유 중" : canBuy ? "구매" : "금액 부족"}
          </button>
        </div>
        <p className="shop-hint">업무용 의자에 앉아 있으면 1분마다 1원이 쌓여요.</p>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}
