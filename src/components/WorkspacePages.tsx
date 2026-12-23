import { MemberAdminActions } from "./MemberAdminActions";
import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { AvatarPreview } from "./AvatarPreview";
import { TextPrompt } from "./TextPrompt";
import type { GuestProfile } from "../storage";
import { memberPresenceLabel, type Status } from "../shared/protocol";
import type { AvatarConfig } from "../shared/avatar";
import {
  formatTodoDate,
  loadDatedTodos,
  loadTodoCategories,
  loadEvents,
  loadFocusSessions,
  loadWorkspaceSettings,
  saveDatedTodos,
  saveEvents,
  saveWorkspaceSettings,
  shiftISO,
  todayISO,
  type CalendarEvent,
  type DatedTodo,
  type TodoCategory,
  type FocusSession,
  type WorkspaceSettings,
} from "../workspaceData";

function monthLabel(y: number, m: number) {
  return `${y}년 ${m + 1}월`;
}

export function TasksPage({
  todos,
  onChange,
  categories,
  onCategoriesChange,
  onGoto,
}: {
  todos: DatedTodo[];
  onChange: (list: DatedTodo[]) => void;
  categories: TodoCategory[];
  onCategoriesChange: (list: TodoCategory[]) => void;
  onGoto?: (view: "calendar") => void;
}) {
  const [date, setDate] = useState(todayISO);
  const [asking, setAsking] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [activeCategory, setActiveCategory] = useState("");
  const dragging = useRef<{ kind: "category" | "todo"; id: string; pointerId: number } | null>(null);
  const dropTarget = useRef<{ id: string; categoryId: string; after: boolean } | null>(null);
  const [dropHint, setDropHint] = useState<{ kind: "category" | "todo"; id: string; after: boolean } | null>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const dayTodos = todos.filter((t) => t.date === date);
  const categoryIdOf = (todo: DatedTodo) =>
    categories.some((category) => category.id === todo.categoryId) ? todo.categoryId! : "";
  const selectedCategory = categories.find((category) => category.id === activeCategory);
  const add = (text: string) => {
    onChange([...todos, {
      id: `t${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text, done: false, date, categoryId: selectedCategory?.id,
    }]);
    setAsking(false);
  };
  const addCategory = (text: string) => {
    const name = text.trim().slice(0, 24);
    if (!name) return;
    const existing = categories.find((category) => category.name.toLocaleLowerCase("ko") === name.toLocaleLowerCase("ko"));
    if (!existing && categories.length < 20) {
      const next = { id: `c${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name };
      onCategoriesChange([...categories, next]);
    }
    setAddingCategory(false);
  };
  const deleteCategory = (id: string) => {
    onChange(todos.map((todo) => todo.categoryId === id ? { ...todo, categoryId: undefined } : todo));
    onCategoriesChange(categories.filter((category) => category.id !== id));
    if (activeCategory === id) setActiveCategory("");
  };
  const moveCategory = (id: string, direction: -1 | 1) => {
    const index = categories.findIndex((category) => category.id === id);
    const other = index + direction;
    if (index < 0 || other < 0 || other >= categories.length) return;
    const next = [...categories];
    [next[index], next[other]] = [next[other], next[index]];
    onCategoriesChange(next);
  };
  const moveTodo = (id: string, group: DatedTodo[], direction: -1 | 1) => {
    const index = group.findIndex((todo) => todo.id === id);
    const other = index + direction;
    if (other < 0 || other >= group.length) return;
    const next = [...todos];
    const from = next.findIndex((todo) => todo.id === group[index].id);
    const to = next.findIndex((todo) => todo.id === group[other].id);
    [next[from], next[to]] = [next[to], next[from]];
    onChange(next);
  };
  const startDrag = (kind: "category" | "todo", id: string, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    dragging.current = { kind, id, pointerId: e.pointerId };
    dropTarget.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const moveDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const active = dragging.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const hit = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const section = hit?.closest<HTMLElement>("[data-category-id]");
    if (!section) {
      dropTarget.current = null;
      setDropHint(null);
      return;
    }
    const categoryId = section.dataset.categoryId === "uncategorized" ? "" : section.dataset.categoryId ?? "";
    if (active.kind === "category" && !categoryId) {
      dropTarget.current = null;
      setDropHint(null);
      return;
    }
    const card = active.kind === "todo" ? hit?.closest<HTMLElement>("[data-todo-id]") : null;
    const target = active.kind === "category" ? section : card ?? section;
    const id = active.kind === "category" ? categoryId : card?.dataset.todoId ?? "";
    if (id === active.id) {
      dropTarget.current = null;
      setDropHint(null);
      return;
    }
    const rect = target.getBoundingClientRect();
    const after = e.clientY >= rect.top + rect.height / 2;
    dropTarget.current = { id, categoryId, after };
    setDropHint({ kind: active.kind, id: id || categoryId || "uncategorized", after });
  };
  const finishDrag = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const active = dragging.current;
    if (!active || active.pointerId !== e.pointerId) return;
    const target = dropTarget.current;
    dragging.current = null;
    dropTarget.current = null;
    setDropHint(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (e.type === "pointercancel" || !target) return;
    if (active.kind === "category") {
      const moved = categories.find((category) => category.id === active.id);
      if (!moved) return;
      const next = categories.filter((category) => category.id !== active.id);
      const index = next.findIndex((category) => category.id === target.categoryId);
      if (index < 0) return;
      next.splice(index + (target.after ? 1 : 0), 0, moved);
      onCategoriesChange(next);
    } else {
      const moved = todos.find((todo) => todo.id === active.id);
      if (!moved) return;
      const next = todos.filter((todo) => todo.id !== active.id);
      const index = target.id
        ? next.findIndex((todo) => todo.id === target.id)
        : next.reduce((last, todo, i) => todo.date === date && categoryIdOf(todo) === target.categoryId ? i : last, -1) + 1;
      if (index < 0) return;
      next.splice(index + (target.id && target.after ? 1 : 0), 0, {
        ...moved, categoryId: target.categoryId || undefined,
      });
      onChange(next);
    }
  };
  const dragKey = (kind: "category" | "todo", id: string, group: DatedTodo[], e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    if (kind === "category") moveCategory(id, e.key === "ArrowUp" ? -1 : 1);
    else moveTodo(id, group, e.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">MY TO-DO</div>
          <h1>할 일 <span className="heading-sparkle">✦</span></h1>
          <p>날짜별로 할 일을 모아 둬요. 필요할 때 카테고리를 추가할 수 있어요.</p>
        </div>
        <div className="task-add-actions">
          <button type="button" className="btn btn-primary" data-testid="add-task" onClick={() => { setActiveCategory(""); setAsking(true); }}>
            ＋ 새 할 일
          </button>
        </div>
      </div>
      <TextPrompt
        open={asking}
        title="새 할 일"
        hint={`${formatTodoDate(date)} · ${selectedCategory ? selectedCategory.name : "할 일 목록"}에 저장돼요.`}
        placeholder="할 일을 적어 주세요"
        confirm="추가"
        testId="task-prompt"
        onConfirm={add}
        onClose={() => setAsking(false)}
      />
      <TextPrompt
        open={addingCategory}
        title="새 카테고리"
        hint="할 일을 종류별로 묶어 보세요. 최대 20개까지 만들 수 있어요."
        placeholder="카테고리 이름"
        confirm="추가"
        testId="category-prompt"
        onConfirm={addCategory}
        onClose={() => setAddingCategory(false)}
      />
      <div className="panel task-date-panel">
        <div className="task-date-copy">
          <span className="panel-kicker">DAILY TO-DO</span>
          <h2>{formatTodoDate(date)}{date === todayISO() ? " · 오늘" : ""}</h2>
          <p>{dayTodos.length}개 · 완료 {dayTodos.filter((todo) => todo.done).length}개</p>
        </div>
        <div className="task-date-controls">
          <button type="button" className="date-arrow" aria-label="이전 날짜" onClick={() => setDate(shiftISO(date, -1))}>‹</button>
          <div className="task-date-picker">
            <button type="button" aria-label="날짜 선택" onClick={() => {
              if (typeof dateInput.current?.showPicker === "function") dateInput.current.showPicker();
              else dateInput.current?.focus();
            }}>{formatTodoDate(date)} ▾</button>
            <input ref={dateInput} type="date" value={date} aria-label="작업 날짜" onChange={(e) => setDate(e.target.value || todayISO())} />
          </div>
          <button type="button" className="date-arrow" aria-label="다음 날짜" onClick={() => setDate(shiftISO(date, 1))}>›</button>
          <button type="button" className="btn" onClick={() => setDate(todayISO())}>오늘</button>
        </div>
      </div>
      <div className="task-list-heading">
        <strong>할 일 목록</strong>
        <span>체크하면 저장돼요{onGoto ? " · 캘린더에서도 확인할 수 있어요" : ""}</span>
      </div>
      <div className="task-category-toolbar">
        <button type="button" className="btn" data-testid="add-category" disabled={categories.length >= 20} onClick={() => setAddingCategory(true)}>
          ＋ 카테고리 추가
        </button>
      </div>
      <div className="task-page-list">
        {[{ id: "", name: "" }, ...categories].map((category, categoryIndex) => {
          const group = dayTodos.filter((todo) => categoryIdOf(todo) === category.id);
          return (
            <section key={category.id || "uncategorized"}
              className={`task-category${categoryIndex === 0 ? " uncategorized" : ""}${dropHint?.kind === "category" && dropHint.id === category.id ? dropHint.after ? " drop-after" : " drop-before" : ""}${dropHint?.kind === "todo" && dropHint.id === (category.id || "uncategorized") ? " drop-into" : ""}`}
              data-category-id={category.id || "uncategorized"} data-testid={categoryIndex === 0 ? "task-uncategorized" : "task-category"}>
              {categoryIndex > 0 && <div className="task-category-head">
                <h3>{category.name} <span>{group.length}</span></h3>
                <div className="task-order-actions">
                  <button type="button" className="task-drag-handle" aria-label={`${category.name} 카테고리 드래그하여 순서 변경 (방향키도 가능)`}
                    onPointerDown={(e) => startDrag("category", category.id, e)} onPointerMove={moveDrag}
                    onPointerUp={finishDrag} onPointerCancel={finishDrag}
                    onKeyDown={(e) => dragKey("category", category.id, group, e)}>⠿</button>
                  <button type="button" aria-label={`${category.name} 카테고리 삭제`} title="이 카테고리의 할 일은 일반 목록으로 옮겨요" onClick={() => deleteCategory(category.id)}>삭제</button>
                  <button type="button" aria-label={`${category.name}에 할 일 추가`} onClick={() => { setActiveCategory(category.id); setAsking(true); }}>＋ 할 일</button>
                </div>
              </div>}
              {group.length === 0 && (categoryIndex > 0 || categories.length === 0) && <p className="task-category-empty">이 날짜에는 할 일이 없어요.</p>}
              {group.map((todo) => (
                <div key={todo.id} data-todo-id={todo.id}
                  className={`panel task-card${todo.done ? " done" : ""}${dropHint?.kind === "todo" && dropHint.id === todo.id ? dropHint.after ? " drop-after" : " drop-before" : ""}`}>
                  <input className="task-check" type="checkbox" aria-label={`${todo.text} 완료`} checked={todo.done}
                    onChange={() => onChange(todos.map((item) => item.id === todo.id ? { ...item, done: !item.done } : item))} />
                  <div className="task-main">
                    <strong>{todo.text}</strong>
                    <span>{formatTodoDate(todo.date)}</span>
                  </div>
                  {categories.length > 0 && <label className="task-card-category">
                    <select aria-label={`${todo.text} 카테고리`} value={category.id}
                      onChange={(e) => onChange(todos.map((item) => item.id === todo.id ? { ...item, categoryId: e.target.value } : item))}>
                      <option value="">할 일 목록</option>
                      {categories.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                    </select>
                  </label>}
                  <div className="task-order-actions">
                    <button type="button" className="task-drag-handle" aria-label={`${todo.text} 드래그하여 순서 변경 (방향키도 가능)`}
                      onPointerDown={(e) => startDrag("todo", todo.id, e)} onPointerMove={moveDrag}
                      onPointerUp={finishDrag} onPointerCancel={finishDrag}
                      onKeyDown={(e) => dragKey("todo", todo.id, group, e)}>⠿</button>
                  </div>
                  <div className="task-move-label">
                    <button type="button" aria-label={`${todo.text} 날짜 변경`} onClick={(e) => {
                      const input = e.currentTarget.nextElementSibling as HTMLInputElement;
                      if (typeof input.showPicker === "function") input.showPicker();
                      else input.focus();
                    }}>{formatTodoDate(todo.date)} ▾</button>
                    <input className="task-move-date" type="date" value={todo.date} aria-label={`${todo.text} 날짜 입력`}
                      onChange={(e) => onChange(todos.map((item) => item.id === todo.id ? { ...item, date: e.target.value || todo.date } : item))} />
                  </div>
                  <button type="button" className="btn btn-ghost" aria-label={`${todo.text} 삭제`} onClick={() => onChange(todos.filter((item) => item.id !== todo.id))}>✕</button>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function CalendarPage({
  todos,
  events,
  onEvents,
}: {
  todos: DatedTodo[];
  events: CalendarEvent[];
  onEvents: (list: CalendarEvent[]) => void;
}) {
  const today = todayISO();
  const [cursor, setCursor] = useState(() => {
    const [y, m] = today.split("-").map(Number);
    return { y, m: m - 1 };
  });
  const [selected, setSelected] = useState(today);
  const [asking, setAsking] = useState(false);

  const grid = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1);
    const start = new Date(first);
    start.setDate(1 - ((first.getDay() + 6) % 7)); // Monday-start
    const cells: { iso: string; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const iso = todayISO(d);
      cells.push({ iso, inMonth: d.getMonth() === cursor.m });
    }
    return cells;
  }, [cursor]);

  const dayTodos = todos.filter((t) => t.date === selected);
  const dayEvents = events.filter((e) => e.date === selected);

  const addEvent = (title: string) => {
    onEvents([...events, { id: `e${Date.now()}`, date: selected, title }]);
    setAsking(false);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">PLAN YOUR DAYS</div>
          <h1>
            캘린더 <span className="heading-sparkle">✦</span>
          </h1>
          <p>할 일과 일정을 한곳에서 살펴봐요.</p>
        </div>
        <button type="button" className="btn btn-primary" data-testid="add-event" onClick={() => setAsking(true)}>
          ＋ 일정 추가
        </button>
      </div>
      <TextPrompt
        open={asking}
        title="일정 추가"
        hint={`${selected}에 저장돼요.`}
        placeholder="일정 제목"
        confirm="추가"
        testId="event-prompt"
        onConfirm={addEvent}
        onClose={() => setAsking(false)}
      />
      <div className="panel calendar-panel">
        <div className="calendar-top">
          <div>
            <h2>{monthLabel(cursor.y, cursor.m)}</h2>
            <span>나의 작업 일정</span>
          </div>
          <div className="calendar-nav">
            <button type="button" onClick={() => setCursor((c) => (c.m === 0 ? { y: c.y - 1, m: 11 } : { y: c.y, m: c.m - 1 }))}>
              ‹
            </button>
            <button
              type="button"
              onClick={() => {
                const [y, m] = today.split("-").map(Number);
                setCursor({ y, m: m - 1 });
                setSelected(today);
              }}
            >
              오늘
            </button>
            <button type="button" onClick={() => setCursor((c) => (c.m === 11 ? { y: c.y + 1, m: 0 } : { y: c.y, m: c.m + 1 }))}>
              ›
            </button>
          </div>
        </div>
        <div className="calendar-grid">
          {["월", "화", "수", "목", "금", "토", "일"].map((w) => (
            <div key={w} className="calendar-weekday">
              {w}
            </div>
          ))}
          {grid.map((c) => {
            const hasTodo = todos.some((t) => t.date === c.iso);
            const hasEvent = events.some((e) => e.date === c.iso);
            const cls = [
              "calendar-day",
              !c.inMonth ? "other" : "",
              c.iso === today ? "today" : "",
              c.iso === selected ? "selected" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button key={c.iso} type="button" className={cls} onClick={() => setSelected(c.iso)}>
                <span className="day-num">{Number(c.iso.slice(8))}</span>
                <div className="day-dots">
                  {hasTodo && <i className="day-dot task" />}
                  {hasEvent && <i className="day-dot" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div className="panel selected-day-panel">
        <div className="panel-heading">
          <div>
            <span className="panel-kicker">SCHEDULE</span>
            <h3>{selected}</h3>
          </div>
        </div>
        <div className="selected-date-items">
          {dayEvents.map((e) => (
            <div key={e.id} className="date-item">
              <span className="date-time">{e.time ?? "하루"}</span>
              <strong>{e.title}</strong>
              <button type="button" className="btn btn-ghost" onClick={() => onEvents(events.filter((x) => x.id !== e.id))}>
                ✕
              </button>
            </div>
          ))}
          {dayTodos.map((t) => (
            <div key={t.id} className="date-item">
              <span className="date-time">할 일</span>
              <strong>
                {t.done ? "✓ " : ""}
                {t.text}
              </strong>
            </div>
          ))}
          {dayEvents.length === 0 && dayTodos.length === 0 && <div className="date-empty">이 날짜에는 아직 일정이 없어요.</div>}
        </div>
      </div>
    </>
  );
}

export function FocusPage({ sessions }: { sessions: FocusSession[] }) {
  const today = todayISO();
  const todayMin = sessions.filter((s) => todayISO(new Date(s.endedAt)) === today).reduce((a, s) => a + s.minutes, 0);
  const totalMin = sessions.reduce((a, s) => a + s.minutes, 0);
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR LITTLE WINS</div>
          <h1>
            집중 기록 <span className="heading-sparkle">✦</span>
          </h1>
          <p>타이머를 끝까지 마친 집중만 남겨 둬요.</p>
        </div>
      </div>
      <div className="stats-strip focus-stats">
        <div className="stat-card">
          <span>오늘 집중</span>
          <strong>{todayMin}분</strong>
        </div>
        <div className="stat-card">
          <span>누적 집중</span>
          <strong>{totalMin}분</strong>
        </div>
        <div className="stat-card">
          <span>완료 세션</span>
          <strong>{sessions.length}회</strong>
          <small className="stat-help">타이머를 0초까지 마친 횟수</small>
        </div>
      </div>
      <div className="panel history-panel">
        <div className="panel-heading">
          <div>
            <span className="panel-kicker">RECENT SESSIONS</span>
            <h3>최근 집중 기록</h3>
          </div>
        </div>
        <p className="focus-history-note">설정한 시간이 끝까지 완료된 집중만 기록돼요. 중간에 그만두면 포함되지 않아요.</p>
        {sessions.length === 0 && <div className="history-empty">아직 완료한 집중이 없어요. 타이머를 끝까지 돌려 보세요.</div>}
        {sessions.map((s) => (
          <div key={s.id} className="history-row">
            <div className="history-icon">◷</div>
            <div className="history-copy">
              <strong>집중 완료</strong>
              <span>{new Date(s.endedAt).toLocaleString("ko-KR")}</span>
            </div>
            <div className="history-duration">{s.minutes}분</div>
          </div>
        ))}
      </div>
    </>
  );
}

export function MembersPage({
  rows,
  room,
  onCopy,
  admin = false,
  onKick,
  onDelete,
}: {
  rows: { key: string; name: string; avatar: AvatarConfig; status: Status | "offline"; mine: boolean }[];
  room: string;
  onCopy: (msg: string) => void;
  /** 관리자 모드면 다른 멤버마다 삭제·강퇴 버튼을 보여 줘요 */
  admin?: boolean;
  onKick?: (name: string) => void;
  onDelete?: (name: string) => void;
}) {
  const inviteUrl = `${location.origin}${location.pathname}?room=${encodeURIComponent(room)}`;
  const inviteCode = room.toUpperCase();
  const copy = async (text: string, ok: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onCopy(ok);
    } catch {
      onCopy("복사에 실패했어요. 주소를 직접 복사해 주세요.");
    }
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">OUR LITTLE COMMUNITY</div>
          <h1>
            멤버 <span className="heading-sparkle">✦</span>
          </h1>
          <p>함께 작업실을 채워가는 사람들.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => copy(inviteUrl, "초대 링크를 복사했어요")}>
          ＋ 친구 초대
        </button>
      </div>
      <div className="members-grid">
        {rows.map((u) => (
          <div key={u.key} className={u.status === "offline" ? "panel member-card offline" : "panel member-card"}>
            <div className="member-face">
              <AvatarPreview avatar={u.avatar} scale={2} walk={false} />
            </div>
            <div className="member-card-main">
              <strong>
                {u.name}
                {u.mine ? " (나)" : ""}
              </strong>
              <span>{memberPresenceLabel(u.status)}</span>
            </div>
            <span className={`status ${u.status}`}>{memberPresenceLabel(u.status)}</span>
            {admin && !u.mine && onKick && onDelete && <MemberAdminActions name={u.name} online={u.status !== "offline"} onKick={onKick} onDelete={onDelete} />}
          </div>
        ))}
      </div>
      <div className="panel invite-info">
        <div className="invite-icon">✉</div>
        <div>
          <h3>우리 작업실에 친구를 초대해 보세요</h3>
          <p>
            초대 코드 <strong>{inviteCode}</strong> 또는 링크를 공유하면 같은 방에 들어올 수 있어요.
          </p>
        </div>
        <button type="button" className="btn" onClick={() => copy(inviteCode, "초대 코드를 복사했어요")}>
          코드 복사
        </button>
        <button type="button" className="btn" onClick={() => copy(inviteUrl, "초대 링크를 복사했어요")}>
          링크 복사
        </button>
      </div>
    </>
  );
}

export function SettingsPage({
  profile,
  settings,
  onSettings,
  onEdit,
  onFlash,
}: {
  profile: GuestProfile;
  settings: WorkspaceSettings;
  onSettings: (s: WorkspaceSettings) => void;
  onEdit: () => void;
  onFlash: (msg: string) => void;
}) {
  const toggle = (key: keyof WorkspaceSettings) => {
    const next = { ...settings, [key]: !settings[key] };
    onSettings(next);
    saveWorkspaceSettings(next);
    onFlash(key === "sfx" ? (next.sfx ? "효과음을 켰어요" : "효과음을 껐어요") : next.showFriendStatus ? "친구 상태를 표시해요" : "친구 상태를 숨겼어요");
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">MAKE IT YOURS</div>
          <h1>
            설정 <span className="heading-sparkle">✦</span>
          </h1>
          <p>작업실과 나의 공간을 취향에 맞게.</p>
        </div>
      </div>
      <div className="settings-grid">
        <div className="panel settings-card">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">MY PROFILE</span>
              <h3>나의 프로필</h3>
            </div>
          </div>
          <div className="profile-editor">
            <div className="profile-avatar-large">
              <AvatarPreview avatar={profile.avatar} scale={3} walk={false} />
            </div>
            <div>
              <strong>{profile.name}</strong>
              <p>미니미 꾸미기는 기존 캐릭터 메이커를 그대로 써요.</p>
            </div>
          </div>
          <button type="button" className="btn btn-primary" onClick={onEdit}>
            미니미 꾸미기
          </button>
        </div>
        <div className="panel settings-card">
          <div className="panel-heading">
            <div>
              <span className="panel-kicker">WORKSPACE</span>
              <h3>작업실 설정</h3>
            </div>
          </div>
          <div className="setting-row">
            <div>
              <strong>효과음</strong>
              <span>버튼 및 알림 효과음</span>
            </div>
            <button type="button" className={settings.sfx ? "toggle on" : "toggle"} aria-label="효과음" aria-pressed={settings.sfx} onClick={() => toggle("sfx")}>
              <i />
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>친구 상태 표시</strong>
              <span>친구의 현재 작업 상태를 확인해요</span>
            </div>
            <button
              type="button"
              className={settings.showFriendStatus ? "toggle on" : "toggle"}
              aria-label="친구 상태 표시"
              aria-pressed={settings.showFriendStatus}
              onClick={() => toggle("showFriendStatus")}
            >
              <i />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/** 초기 로드 헬퍼 */
export function bootstrapWorkspace() {
  return {
    todos: loadDatedTodos(),
    categories: loadTodoCategories(),
    events: loadEvents(),
    sessions: loadFocusSessions(),
    settings: loadWorkspaceSettings(),
  };
}

export function persistTodos(list: DatedTodo[]) {
  saveDatedTodos(list);
}
export function persistEvents(list: CalendarEvent[]) {
  saveEvents(list);
}
