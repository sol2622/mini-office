/** 작업실 부가 데이터(할 일·일정·집중 기록·설정). 전부 localStorage. */

export interface DatedTodo {
  id: string;
  text: string;
  done: boolean;
  date: string; // YYYY-MM-DD
}

export interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  time?: string;
}

export interface FocusSession {
  id: string;
  /** 집중이 끝난 시각 */
  endedAt: number;
  /** 완료한 집중 시간(분) */
  minutes: number;
}

export interface WorkspaceSettings {
  sfx: boolean;
  showFriendStatus: boolean;
}

const TODO_KEY = "mini-office:dated-todos:v1";
const EVENT_KEY = "mini-office:calendar:v1";
const FOCUS_KEY = "mini-office:focus-sessions:v1";
const SETTINGS_KEY = "mini-office:workspace-settings:v1";
const LEGACY_TODO_KEY = "mini-office:todos:v1";

export function todayISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function shiftISO(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return todayISO(dt);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadDatedTodos(): DatedTodo[] {
  const stored = readJson<DatedTodo[]>(TODO_KEY, []);
  if (stored.length) {
    return stored
      .filter((t) => t && typeof t.text === "string" && typeof t.date === "string")
      .map((t, i) => ({
        id: String(t.id ?? `t${i}`),
        text: String(t.text).slice(0, 80),
        done: !!t.done,
        date: t.date.slice(0, 10),
      }));
  }
  // PR1 퀵 할 일 마이그레이션
  try {
    const legacy = JSON.parse(localStorage.getItem(LEGACY_TODO_KEY) ?? "[]");
    if (Array.isArray(legacy) && legacy.length) {
      const today = todayISO();
      const migrated = legacy
        .filter((t: { text?: string }) => t && typeof t.text === "string")
        .map((t: { id?: string; text: string; done?: boolean }, i: number) => ({
          id: String(t.id ?? `legacy${i}`),
          text: String(t.text).slice(0, 80),
          done: !!t.done,
          date: today,
        }));
      saveDatedTodos(migrated);
      return migrated;
    }
  } catch {
    /* ignore */
  }
  return [];
}

export function saveDatedTodos(list: DatedTodo[]) {
  localStorage.setItem(TODO_KEY, JSON.stringify(list.slice(0, 200)));
}

export function loadEvents(): CalendarEvent[] {
  const raw = readJson<CalendarEvent[]>(EVENT_KEY, []);
  return raw
    .filter((e) => e && typeof e.title === "string" && typeof e.date === "string")
    .map((e, i) => ({
      id: String(e.id ?? `e${i}`),
      date: e.date.slice(0, 10),
      title: String(e.title).slice(0, 80),
      time: e.time ? String(e.time).slice(0, 8) : undefined,
    }));
}

export function saveEvents(list: CalendarEvent[]) {
  localStorage.setItem(EVENT_KEY, JSON.stringify(list.slice(0, 200)));
}

export function loadFocusSessions(): FocusSession[] {
  const raw = readJson<FocusSession[]>(FOCUS_KEY, []);
  return raw
    .filter((s) => s && Number.isFinite(s.endedAt) && Number.isFinite(s.minutes) && s.minutes > 0)
    .map((s, i) => ({
      id: String(s.id ?? `f${i}`),
      endedAt: Number(s.endedAt),
      minutes: Math.max(1, Math.round(Number(s.minutes))),
    }))
    .sort((a, b) => b.endedAt - a.endedAt)
    .slice(0, 100);
}

export function saveFocusSessions(list: FocusSession[]) {
  localStorage.setItem(FOCUS_KEY, JSON.stringify(list.slice(0, 100)));
}

export function appendFocusSession(minutes: number) {
  if (minutes < 1) return;
  const list = loadFocusSessions();
  list.unshift({ id: `f${Date.now()}`, endedAt: Date.now(), minutes: Math.round(minutes) });
  saveFocusSessions(list);
}

export function loadWorkspaceSettings(): WorkspaceSettings {
  const raw = readJson<Partial<WorkspaceSettings>>(SETTINGS_KEY, {});
  return {
    sfx: raw.sfx !== false,
    showFriendStatus: raw.showFriendStatus !== false,
  };
}

export function saveWorkspaceSettings(s: WorkspaceSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}
