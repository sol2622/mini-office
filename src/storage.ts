import { POMO_DEFAULT_MIN, clampPomoMin } from "./shared/protocol";
import { parseAvatar, validateName, type AvatarConfig } from "./shared/avatar";

// 게스트 프로필·진행도는 이 브라우저의 localStorage에만 저장돼요(서버 DB 없음).
const KEY = "mini-office:guest:v1";
const ACCOUNTS_KEY = "mini-office:accounts:v1";

export interface GuestProfile {
  name: string;
  avatar: AvatarConfig;
}

/** 이름 기준 저장 데이터(돈·구매) */
export interface PlayerProgress {
  coins: number;
  /** 구매한 신발(이속 +20%) */
  shoes: boolean;
}

export interface PlayerAccount extends GuestProfile {
  progress: PlayerProgress;
}

const DEFAULT_PROGRESS: PlayerProgress = { coins: 0, shoes: false };

function readAccounts(): Record<string, PlayerAccount> {
  try {
    const raw = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "{}");
    if (!raw || typeof raw !== "object") return {};
    const out: Record<string, PlayerAccount> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const row = v as Partial<PlayerAccount>;
      const n = validateName(row.name ?? k);
      const a = parseAvatar(row.avatar);
      if (!n.ok || !a) continue;
      const p = row.progress;
      out[n.name] = {
        name: n.name,
        avatar: a,
        progress: {
          coins: Math.max(0, Math.floor(Number(p?.coins) || 0)),
          shoes: !!p?.shoes,
        },
      };
    }
    return out;
  } catch {
    return {};
  }
}

function writeAccounts(all: Record<string, PlayerAccount>) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(all));
}

export function loadAccount(name: string): PlayerAccount | null {
  const n = validateName(name);
  if (!n.ok) return null;
  return readAccounts()[n.name] ?? null;
}

export function saveAccount(account: PlayerAccount) {
  const n = validateName(account.name);
  const a = parseAvatar(account.avatar);
  if (!n.ok || !a) return;
  const all = readAccounts();
  all[n.name] = {
    name: n.name,
    avatar: a,
    progress: {
      coins: Math.max(0, Math.floor(account.progress.coins)),
      shoes: !!account.progress.shoes,
    },
  };
  writeAccounts(all);
  // 현재 세션 프로필도 같이 맞춰 둬요
  saveProfile({ name: n.name, avatar: a });
}

export function saveProgress(name: string, progress: PlayerProgress) {
  const acc = loadAccount(name);
  if (!acc) return;
  saveAccount({ ...acc, progress: { coins: Math.max(0, Math.floor(progress.coins)), shoes: !!progress.shoes } });
}

export function defaultProgress(): PlayerProgress {
  return { ...DEFAULT_PROGRESS };
}

export function loadProfile(): GuestProfile | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!raw) return null;
    const n = validateName(raw.name);
    const a = parseAvatar(raw.avatar);
    // 저장된 이름도 지금 규칙(보이지 않는 문자 제거 등)으로 다시 정리해요.
    return n.ok && a ? { name: n.name, avatar: a } : null;
  } catch {
    return null;
  }
}

export function saveProfile(p: GuestProfile) {
  localStorage.setItem(KEY, JSON.stringify(p));
  // 이름 계정이 없으면 만들고, 있으면 아바타만 갱신
  const all = readAccounts();
  const prev = all[p.name];
  all[p.name] = {
    name: p.name,
    avatar: p.avatar,
    progress: prev?.progress ?? { ...DEFAULT_PROGRESS },
  };
  writeAccounts(all);
}

export function clearProfile() {
  localStorage.removeItem(KEY);
}

// 뽀모도로 시간 설정(분). 이 브라우저에만 저장돼요.
const POMO_KEY = "mini-office:pomodoro:v1";
export interface PomoSettings {
  focus: number;
  break: number;
}
export function loadPomoSettings(): PomoSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(POMO_KEY) ?? "null");
    if (raw) return { focus: clampPomoMin("focus", raw.focus), break: clampPomoMin("break", raw.break) };
  } catch {
    /* 기본값 */
  }
  return { focus: POMO_DEFAULT_MIN.focus, break: POMO_DEFAULT_MIN.break };
}
export function savePomoSettings(s: PomoSettings) {
  localStorage.setItem(POMO_KEY, JSON.stringify(s));
}

/** 상점 상품 */
export const SHOP_SHOES = {
  id: "shoes" as const,
  name: "운동화",
  price: 5,
  speedBonus: 0.2,
  desc: "이동 속도 +20%",
};

/** 오늘 목표(프로필 카드). 브라우저 localStorage만 사용해요. */
const GOAL_KEY = "mini-office:today-goal:v1";
export function loadTodayGoal(): string {
  try {
    return String(localStorage.getItem(GOAL_KEY) ?? "");
  } catch {
    return "";
  }
}
export function saveTodayGoal(text: string) {
  localStorage.setItem(GOAL_KEY, text.slice(0, 80));
}

/** 오늘 할 일(퀵 리스트). PR3에서 날짜별 구조로 확장해요. */
const TODO_KEY = "mini-office:todos:v1";
export interface QuickTodo {
  id: string;
  text: string;
  done: boolean;
}
export function loadQuickTodos(): QuickTodo[] {
  try {
    const raw = JSON.parse(localStorage.getItem(TODO_KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((t) => t && typeof t.text === "string")
      .slice(0, 40)
      .map((t, i) => ({
        id: String(t.id ?? `t${i}`),
        text: String(t.text).slice(0, 80),
        done: !!t.done,
      }));
  } catch {
    return [];
  }
}
export function saveQuickTodos(list: QuickTodo[]) {
  localStorage.setItem(TODO_KEY, JSON.stringify(list.slice(0, 40)));
}

const SOUND_KEY = "mini-office:cafe-sound:v1";
export function loadCafeSoundOn(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}
export function saveCafeSoundOn(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? "1" : "0");
}
