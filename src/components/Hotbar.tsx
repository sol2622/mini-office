// 마인크래프트 같은 HUD 핫바: 번호키(1~9)·클릭/탭·마우스 휠로 칸을 고르고, 고른 칸을 다시 누르면(또는 F/Q) 아이템을 써요.
import { useEffect, useRef, useState, type RefObject } from "react";
import { HOTBAR_SLOTS, ITEM_LABEL, type ItemAction, type Slots } from "../shared/protocol";
import { itemIconUrl } from "../game/items";

const ACT_LABEL: Record<ItemAction, string> = { drink: "마시기", drop: "내려놓기" };
const ACT_KEY: Record<ItemAction, string> = { drink: "F", drop: "Q" };

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

export function Hotbar({
  slots,
  sel,
  onSelect,
  onUse,
  wheelRef,
}: {
  slots: Slots;
  sel: number;
  onSelect: (i: number) => void;
  onUse: (act: ItemAction) => void;
  /** 이 요소 위에서 휠을 돌리면 칸이 바뀌어요(맵 영역) */
  wheelRef: RefObject<HTMLElement | null>;
}) {
  const [menu, setMenu] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const live = useRef({ slots, sel, onSelect, onUse });
  live.current = { slots, sel, onSelect, onUse };
  const item = slots[sel];

  // 다른 칸으로 가거나 아이템이 없어지면 메뉴를 닫아요
  useEffect(() => setMenu(false), [sel, item]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      const { slots, sel, onSelect, onUse } = live.current;
      if (/^[1-9]$/.test(e.key) && Number(e.key) <= HOTBAR_SLOTS) {
        onSelect(Number(e.key) - 1);
      } else if (!e.repeat && slots[sel]) {
        const k = e.key.toLowerCase();
        if (k === "f") onUse("drink");
        else if (k === "q") onUse("drop");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const el = wheelRef.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || typing(e.target)) return; // 핀치 줌은 그대로 둬요
      e.preventDefault();
      acc += e.deltaY || e.deltaX;
      if (Math.abs(acc) < 20) return;
      const dir = acc > 0 ? 1 : -1;
      acc = 0;
      const { sel, onSelect } = live.current;
      onSelect((sel + dir + HOTBAR_SLOTS) % HOTBAR_SLOTS);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelRef]);

  useEffect(() => {
    if (!menu) return;
    const close = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setMenu(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  return (
    <div className="hotbar" ref={barRef} role="toolbar" aria-label="핫바" data-testid="hotbar">
      {slots.slice(0, HOTBAR_SLOTS).map((it, i) => (
        <button
          key={i}
          type="button"
          className={`slot${i === sel ? " on" : ""}${it ? " has" : ""}`}
          data-testid="slot"
          data-slot={i}
          data-item={it ?? ""}
          aria-pressed={i === sel}
          aria-label={`${i + 1}번 칸${it ? `: ${ITEM_LABEL[it]}` : ""}`}
          title={it ? `${ITEM_LABEL[it]} (${i + 1}) — 다시 누르면 사용` : `${i + 1}번 칸`}
          onClick={() => {
            if (i === sel && it) setMenu((m) => !m);
            else onSelect(i);
          }}
        >
          <span className="num" aria-hidden>
            {i + 1}
          </span>
          {it && <img src={itemIconUrl(it)} alt="" draggable={false} />}
        </button>
      ))}
      {menu && item && (
        <div className="slot-menu" role="menu" data-testid="slot-menu" style={{ ["--n" as string]: sel }}>
          {(["drink", "drop"] as ItemAction[]).map((act) => (
            <button
              key={act}
              type="button"
              role="menuitem"
              className="btn btn-ghost"
              data-act={act}
              onClick={() => {
                setMenu(false);
                onUse(act);
              }}
            >
              {ACT_LABEL[act]} <kbd>{ACT_KEY[act]}</kbd>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
