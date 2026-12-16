import { useState } from "react";
import { KIND_SPECS, MAP_LABEL, type Facing, type Furniture, type FurnitureKind, type MapId } from "../shared/map";

/** 화면에서 보이는 방향으로 적은 이동 버튼(바닥 N=-y 는 화면 오른쪽 위 ↗) */
const MOVES: { id: Facing; arrow: string; label: string; dx: number; dy: number }[] = [
  { id: "W", arrow: "↖", label: "왼쪽 위로 옮기기", dx: -1, dy: 0 },
  { id: "N", arrow: "↗", label: "오른쪽 위로 옮기기", dx: 0, dy: -1 },
  { id: "S", arrow: "↙", label: "왼쪽 아래로 옮기기", dx: 0, dy: 1 },
  { id: "E", arrow: "↘", label: "오른쪽 아래로 옮기기", dx: 1, dy: 0 },
];

const FACING_LABEL: Record<Facing, string> = { N: "↗", E: "↘", S: "↙", W: "↖" };

export function canRotate(it: Furniture): boolean {
  const spec = KIND_SPECS[it.kind];
  if (!spec) return false;
  return spec.facings.length >= 2 || (!!spec.swap && it.w !== it.h);
}

/**
 * 편집 모드 도구 막대: 고른 가구 이름 · 옮기기(4방향) · 돌리기 · 지우기 · 추가 · 완료.
 * 맵 위가 아니라 맵 바깥에 두어 가구를 가리지 않아요. 버튼은 모두 44px 이상이에요.
 */
export function EditPanel({
  mapId,
  selected,
  onMove,
  onRotate,
  onDelete,
  onAdd,
  onReset,
  onDone,
}: {
  mapId: MapId;
  selected: Furniture | null;
  onMove: (dx: number, dy: number) => void;
  onRotate: () => void;
  onDelete: () => void;
  onAdd: (kind: FurnitureKind) => void;
  onReset: () => void;
  onDone: () => void;
}) {
  const [palette, setPalette] = useState(false);
  const spec = selected ? KIND_SPECS[selected.kind] : undefined;
  const addable = (Object.keys(KIND_SPECS) as FurnitureKind[]).filter((k) => KIND_SPECS[k]!.addable);
  return (
    <>
      <div className="edit-panel" role="toolbar" aria-label="가구 편집" data-testid="edit-panel">
        <div className="edit-info" data-testid="edit-selected" aria-live="polite">
          {selected && spec ? (
            <>
              <span aria-hidden>{spec.icon}</span> <strong>{spec.label}</strong>
              {selected.kind === "portal" && selected.portalTo ? <span className="edit-sub"> → {MAP_LABEL[selected.portalTo]}</span> : null}
              {selected.facing && spec.facings.length > 1 ? <span className="edit-sub"> · 방향 {FACING_LABEL[selected.facing]}</span> : null}
              <span className="edit-hint"> · 끌어서 옮겨요</span>
            </>
          ) : (
            <span className="edit-hint">가구를 눌러 고르고, 끌어서 옮겨요</span>
          )}
        </div>
        <div className="edit-buttons">
          <div className="edit-pad" role="group" aria-label="옮기기">
            {MOVES.map((m) => (
              <button key={m.id} type="button" className="edit-btn edit-arrow" aria-label={m.label} title={m.label} data-testid={"edit-move-" + m.id} disabled={!selected} onClick={() => onMove(m.dx, m.dy)}>
                {m.arrow}
              </button>
            ))}
          </div>
          <button type="button" className="edit-btn" data-testid="edit-rotate" disabled={!selected || !canRotate(selected)} onClick={onRotate}>
            ⟳ 돌리기
          </button>
          <button type="button" className="edit-btn edit-danger" data-testid="edit-delete" disabled={!selected} onClick={onDelete}>
            🗑 지우기
          </button>
          <button type="button" className="edit-btn" data-testid="edit-add" aria-expanded={palette} onClick={() => setPalette((v) => !v)}>
            ＋ 추가
          </button>
          <button type="button" className="edit-btn edit-done" data-testid="edit-done" onClick={onDone}>
            완료
          </button>
        </div>
      </div>
      {palette && (
        <div className="edit-palette-backdrop" role="presentation" onClick={() => setPalette(false)}>
          <div className="edit-palette" role="dialog" aria-modal="true" aria-labelledby="edit-palette-title" data-testid="edit-palette" onClick={(e) => e.stopPropagation()}>
            <h2 id="edit-palette-title">가구 추가 · {MAP_LABEL[mapId]}</h2>
            <p>고르면 내 캐릭터 근처 빈자리에 놓여요.</p>
            <div className="edit-palette-grid">
              {addable.map((k) => (
                <button
                  key={k}
                  type="button"
                  className="edit-kind"
                  data-testid={"edit-add-" + k}
                  onClick={() => {
                    setPalette(false);
                    onAdd(k);
                  }}
                >
                  <span aria-hidden>{KIND_SPECS[k]!.icon}</span>
                  <span>{KIND_SPECS[k]!.label}</span>
                </button>
              ))}
            </div>
            <div className="edit-palette-foot">
              <button
                type="button"
                className="btn btn-ghost"
                data-testid="edit-reset"
                onClick={() => {
                  if (!window.confirm(MAP_LABEL[mapId] + " 배치를 처음 모습으로 되돌릴까요? 모두의 화면에서 바뀌어요.")) return;
                  setPalette(false);
                  onReset();
                }}
              >
                처음 배치로 되돌리기
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setPalette(false)}>
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
