import { useMemo, useState } from "react";
import { AvatarPreview } from "./AvatarPreview";
import { TextPrompt } from "./TextPrompt";
import type { GuestProfile } from "../storage";
import { memberPresenceLabel, type Status } from "../shared/protocol";
import type { AvatarConfig } from "../shared/avatar";
import {
  loadDatedTodos,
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
  type FocusSession,
  type WorkspaceSettings,
} from "../workspaceData";

function monthLabel(y: number, m: number) {
  return `${y}년 ${m + 1}월`;
}

export function TasksPage({
  todos,
  onChange,
  onGoto,
}: {
  todos: DatedTodo[];
  onChange: (list: DatedTodo[]) => void;
  onGoto?: (view: "calendar") => void;
}) {
  const [date, setDate] = useState(todayISO);
  const [asking, setAsking] = useState(false);
  const dayTodos = todos.filter((t) => t.date === date);
  const add = (text: string) => {
    onChange([...todos, { id: `t${Date.now()}`, text, done: false, date }]);
    setAsking(false);
  };
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">MY TO-DO</div>
          <h1>
            할 일 <span className="heading-sparkle">✦</span>
          </h1>
          <p>날짜별로 할 일을 모아 둬요. 홈 화면에도 오늘 할 일이 보여요.</p>
        </div>
        <button type="button" className="btn btn-primary" data-testid="add-task" onClick={() => setAsking(true)}>
          ＋ 새 할 일
        </button>
      </div>
      <TextPrompt
        open={asking}
        title="새 할 일"
        hint={date === todayISO() ? "오늘 할 일로 저장돼요." : `${date} 할 일로 저장돼요.`}
        placeholder="할 일을 적어 주세요"
        confirm="추가"
        testId="task-prompt"
        onConfirm={add}
        onClose={() => setAsking(false)}
      />
      <div className="panel task-date-panel">
        <div className="task-date-copy">
          <span className="panel-kicker">DAILY TO-DO</span>
          <h2>{date === todayISO() ? "오늘" : date}</h2>
          <p>
            {dayTodos.length}개 · 완료 {dayTodos.filter((t) => t.done).length}개
          </p>
        </div>
        <div className="task-date-controls">
          <button type="button" className="date-arrow" aria-label="이전 날짜" onClick={() => setDate(shiftISO(date, -1))}>
            ‹
          </button>
          <input type="date" value={date} aria-label="작업 날짜" onChange={(e) => setDate(e.target.value || todayISO())} />
          <button type="button" className="date-arrow" aria-label="다음 날짜" onClick={() => setDate(shiftISO(date, 1))}>
            ›
          </button>
          <button type="button" className="btn" onClick={() => setDate(todayISO())}>
            오늘
          </button>
        </div>
      </div>
      <div className="task-list-heading">
        <strong>할 일 목록</strong>
        <span>체크하면 저장돼요{onGoto ? " · 캘린더에서도 확인할 수 있어요" : ""}</span>
      </div>
      <div className="task-page-list">
        {dayTodos.length === 0 && (
          <div className="page-stub">
            <strong>이 날짜에는 할 일이 없어요</strong>
            ＋ 새 할 일로 추가해 보세요.
          </div>
        )}
        {dayTodos.map((t) => (
          <div key={t.id} className={t.done ? "panel task-card done" : "panel task-card"}>
            <input
              className="task-check"
              type="checkbox"
              checked={t.done}
              onChange={() => onChange(todos.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
            />
            <div className="task-main">
              <strong>{t.text}</strong>
              <span>{t.date}</span>
            </div>
            <label className="task-move-label">
              날짜
              <input
                className="task-move-date"
                type="date"
                value={t.date}
                onChange={(e) => {
                  const next = e.target.value || t.date;
                  onChange(todos.map((x) => (x.id === t.id ? { ...x, date: next } : x)));
                }}
              />
            </label>
            <button type="button" className="btn btn-ghost" aria-label="삭제" onClick={() => onChange(todos.filter((x) => x.id !== t.id))}>
              ✕
            </button>
          </div>
        ))}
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
}: {
  rows: { key: string; name: string; avatar: AvatarConfig; status: Status | "offline"; mine: boolean }[];
  room: string;
  onCopy: (msg: string) => void;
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
