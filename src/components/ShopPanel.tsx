import { RIDE_LIST, SHOP_SHOES, type RideSpec } from "../shared/rides";
import type { RideId } from "../shared/protocol";

export function ShopPanel({
  open,
  coins,
  hasShoes,
  ownedRides,
  activeRide,
  onBuyShoes,
  onRide,
  onClose,
}: {
  open: boolean;
  coins: number;
  hasShoes: boolean;
  ownedRides: RideId[];
  activeRide: RideId | null;
  onBuyShoes: () => void;
  onRide: (id: RideId) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  const canBuyShoes = !hasShoes && coins >= SHOP_SHOES.price;
  return (
    <div className="shop-backdrop" role="presentation" data-testid="shop-panel" onClick={onClose}>
      <div className="shop-panel" role="dialog" aria-modal="true" aria-labelledby="shop-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="shop-title">광장 상점</h2>
        <p className="shop-coins">보유 금액: <b>{coins}</b>원</p>
        <div className="shop-list">
          <div className="shop-item">
            <div className="shop-item-icon" aria-hidden>
              👟
            </div>
            <div className="shop-item-body">
              <b>{SHOP_SHOES.name}</b>
              <span>{SHOP_SHOES.desc}</span>
              <em>{SHOP_SHOES.price}원</em>
            </div>
            <button type="button" className="btn btn-primary" disabled={!canBuyShoes && !hasShoes} data-testid="buy-shoes" onClick={onBuyShoes}>
              {hasShoes ? "보유 중" : canBuyShoes ? "구매" : "금액 부족"}
            </button>
          </div>
          {RIDE_LIST.map((ride) => (
            <RideRow key={ride.id} ride={ride} coins={coins} owned={ownedRides.includes(ride.id)} active={activeRide === ride.id} onRide={onRide} />
          ))}
        </div>
        <p className="shop-hint">한 번에 하나만 탈 수 있어요. 내리면 신발 속도(신발이 없으면 걷기)로 돌아가요. 업무용 의자에 앉아 있으면 1분마다 1원이 쌓여요.</p>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          닫기
        </button>
      </div>
    </div>
  );
}

function RideRow({
  ride,
  coins,
  owned,
  active,
  onRide,
}: {
  ride: RideSpec;
  coins: number;
  owned: boolean;
  active: boolean;
  onRide: (id: RideId) => void;
}) {
  const canBuy = !owned && coins >= ride.price;
  const label = active ? "내리기" : owned ? "타기" : canBuy ? "구매" : "금액 부족";
  return (
    <div className={active ? "shop-item on" : "shop-item"}>
      <div className="shop-item-icon" aria-hidden>
        {ride.icon}
      </div>
      <div className="shop-item-body">
        <b>{ride.name}</b>
        <span>{ride.desc}</span>
        <em>{owned ? "보유 중" : `${ride.price}원`}</em>
      </div>
      <button type="button" className="btn btn-primary" disabled={!owned && !canBuy} data-testid={`ride-${ride.id}`} onClick={() => onRide(ride.id)}>
        {label}
      </button>
    </div>
  );
}
