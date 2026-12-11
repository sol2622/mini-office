import { stripInvisible } from "./text";
import type { AvatarConfig } from "./avatar";

export type Status = "focus" | "away" | "chat";
export const STATUSES: readonly Status[] = ["focus", "away", "chat"];
export const STATUS_LABEL: Record<Status, string> = { focus: "집중 중", away: "자리 비움", chat: "수다 가능" };

export type Emote = "wave" | "heart" | "clap" | "coffee";
export const EMOTES: readonly Emote[] = ["wave", "heart", "clap", "coffee"];
export const EMOTE_LABEL: Record<Emote, string> = { wave: "손 흔들기", heart: "하트", clap: "박수", coffee: "커피" };

export type Dir = "down" | "up" | "left" | "right";
export const DIRS: readonly Dir[] = ["down", "up", "left", "right"];

export const ROOM_CAP = 30;

/**
 * 방 이름 규칙(클라이언트 ?room= 과 Worker가 같이 씀): 소문자·숫자·가운데 하이픈, 1~24자.
 * 맞지 않으면 Worker가 400으로 거부해서 Durable Object가 만들어지지 않아요.
 */
export const ROOM_NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
export const isValidRoomName = (r: string): boolean => ROOM_NAME_RE.test(r);
export const CHAT_MAX_LEN = 200;
export const CHAT_HISTORY = 100;
export const MOVE_MIN_INTERVAL_MS = 80; // 초당 약 10~12회
/** 걷는 속도(바닥 px/s). 클라이언트 이동과 서버 과속 검증이 같이 써요. */
export const MOVE_SPEED = 120;
/**
 * 서버의 이동 거리 예산(px). 걸어서 갈 수 있는 거리는 MOVE_SPEED x MOVE_SLACK 으로 차오르는 예산 안에서만 받아 줘요.
 * 메시지가 몰려 도착해도(프레임 지연·네트워크 지터) 평균 속도는 지켜지고, 예산 상한(MOVE_BUDGET_CAP_PX)만큼만 한꺼번에 쓸 수 있어요.
 */
export const MOVE_SLACK = 1.3;
export const MOVE_BUDGET_CAP_PX = 60;
export const MOVE_BUDGET_REFILL_PX_PER_MS = (MOVE_SPEED * MOVE_SLACK) / 1000;
/** 한 번의 move 메시지로 옮길 수 있는 최대 거리(바닥 px). 정상 클라이언트는 100ms마다 보내서 약 12px. */
export const MOVE_MAX_STEP_PX = 24;
/** status 메시지 최소 간격(서버가 강제, 클라이언트는 이 간격을 지켜 보내요) */
export const STATUS_MIN_INTERVAL_MS = 500;
export const CHAT_RATE = { count: 5, windowMs: 5000 };

/** 뽀모도로 타이머 단계 */
export const TIMER_PHASES = ["focus", "break"] as const;
export type TimerPhase = (typeof TIMER_PHASES)[number];
/** 타이머 시간 범위(분): 화면에서 고를 수 있는 값. 기본 집중 25분 / 휴식 5분. */
export const POMO_DEFAULT_MIN = { focus: 25, break: 5 } as const;
export const POMO_RANGE_MIN = { focus: { min: 1, max: 90 }, break: { min: 1, max: 30 } } as const;
/** 분 단위 입력을 범위 안의 정수로(숫자가 아니면 기본값). */
export function clampPomoMin(phase: TimerPhase, v: unknown): number {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return POMO_DEFAULT_MIN[phase];
  return Math.min(POMO_RANGE_MIN[phase].max, Math.max(POMO_RANGE_MIN[phase].min, n));
}
/** 서버가 받아 주는 남은 시간(ms): 1초 ~ 범위 최댓값. */
export const POMO_MIN_MS = 1000;
export const POMO_MAX_MS: Record<TimerPhase, number> = { focus: POMO_RANGE_MIN.focus.max * 60_000, break: POMO_RANGE_MIN.break.max * 60_000 };
/** timer 메시지 최소 간격(서버가 강제) */
export const TIMER_MIN_INTERVAL_MS = 500;
/** 다른 사람에게 보여 주는 타이머: 보낸 시점에 남은 시간(ms). 각 화면이 자기 시계로 카운트다운해요(시계 차이 없음). */
export interface TimerState {
  phase: TimerPhase;
  left: number;
}

export interface UserState {
  id: string;
  name: string;
  avatar: AvatarConfig;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  status: Status;
  /** 뽀모도로 타이머가 돌고 있으면 */
  timer?: TimerState;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
}

// 클라이언트 → 서버
export type ClientMsg =
  | { t: "join"; name: string; avatar: AvatarConfig; sid?: string }
  | { t: "move"; x: number; y: number; dir: Dir; moving: boolean }
  | { t: "chat"; text: string }
  | { t: "status"; status: Status }
  | { t: "emote"; emote: Emote }
  /** 개인 뽀모도로: 시작할 때(단계가 바뀔 때)만 한 번 보내요. ms = 이 단계의 남은 시간. 끝났거나 멈추면 phase "off". */
  | { t: "timer"; phase: TimerPhase | "off"; ms?: number }
  | { t: "leave" };

// 서버 → 클라이언트
export type ServerMsg =
  | { t: "welcome"; you: string; users: UserState[]; chat: ChatMessage[] }
  | { t: "joined"; user: UserState }
  | { t: "moved"; id: string; x: number; y: number; dir: Dir; moving: boolean }
  /** 서버가 이동을 거절했을 때(과속·벽 통과) 보낸 사람에게만: 서버가 아는 마지막 위치로 되돌려요 */
  | { t: "correct"; x: number; y: number }
  | { t: "chat"; msg: ChatMessage }
  | { t: "status"; id: string; status: Status }
  | { t: "emote"; id: string; emote: Emote }
  | { t: "timer"; id: string; timer: TimerState | null }
  | { t: "left"; id: string }
  | { t: "error"; code: "full" | "bad_join" | "name_taken" | "rate_limited" | "bad_message" | "join_timeout"; message: string };

/** 채팅 정리: 보이지 않는 문자(U+200B–200F 등)·제어문자 제거, NFC 정규화, 공백 정리, 길이 제한. 비면 null. */
export function cleanChat(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = stripInvisible(raw)
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return null;
  return [...text].slice(0, CHAT_MAX_LEN).join("");
}
