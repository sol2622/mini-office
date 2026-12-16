import { HELD_LABEL, type CoffeeKind } from "../shared/protocol";

export type HotbarSlot = "hands" | CoffeeKind;

/** 현재 쓰는 슬롯(1–3). 키 4–9는 빈 칸으로 예약해 두었어요. */
const SLOTS: HotbarSlot[] = ["hands", "americano", "iced"];

const SLOT_ICON: Record<HotbarSlot, string> = {
  hands: "✋",
  americano: "☕",
  iced: "🥤",
};

const SLOT_TITLE: Record<HotbarSlot, string> = {
  hands: "맨손",
  americano: HELD_LABEL.americano,
  iced: HELD_LABEL.iced,
};

export function Hotbar({
  selected,
  owned,
  onSelect,
}: {
  selected: HotbarSlot;
  owned: ReadonlySet<CoffeeKind>;
  onSelect: (slot: HotbarSlot) => void;
}) {
  return (
    <div className="hotbar" role="toolbar" aria-label="들고 다니는 물건" data-testid="hotbar">
      {SLOTS.map((slot, i) => {
        const locked = slot !== "hands" && !owned.has(slot);
        const on = selected === slot;
        return (
          <button
            key={slot}
            type="button"
            className={`hotbar-slot${on ? " on" : ""}${locked ? " locked" : ""}`}
            aria-pressed={on}
            aria-label={`${i + 1}. ${SLOT_TITLE[slot]}${locked ? " (없음)" : ""}`}
            title={`${i + 1} · ${SLOT_TITLE[slot]}`}
            disabled={locked}
            data-slot={slot}
            onClick={() => onSelect(slot)}
          >
            <span className="hotbar-key" aria-hidden>
              {i + 1}
            </span>
            <span className="hotbar-icon" aria-hidden>
              {SLOT_ICON[slot]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export { SLOTS as HOTBAR_SLOTS };
