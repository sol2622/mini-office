import { stripInvisible } from "./text";
import type { AvatarConfig } from "./avatar";

export type Status = "focus" | "away" | "chat";
export const STATUSES: readonly Status[] = ["focus", "away", "chat"];
export const STATUS_LABEL: Record<Status, string> = { focus: "집중 중", away: "자리비움", chat: "수다 가능" };

export type Emote = "wave" | "heart" | "clap" | "coffee";
export const EMOTES: readonly Emote[] = ["wave", "heart", "clap", "coffee"];
export const EMOTE_LABEL: Record<Emote, string> = { wave: "손 흔들기", heart: "하트", clap: "박수", coffee: "커피" };

/** 핫바 아이템. 서버가 사람마다 소지품을 들고 있어서, 클라이언트는 없는 아이템을 가졌다고 우길 수 없어요. */
export type ItemKind = "coffee";
export const ITEM_KINDS: readonly ItemKind[] = ["coffee"];
export const ITEM_LABEL: Record<ItemKind, string> = { coffee: "커피" };
export type ItemAction = "drink" | "drop";
export const ITEM_ACTIONS: readonly ItemAction[] = ["drink", "drop"];
/** 핫바 칸 수(번호키 1~9) */
export const HOTBAR_SLOTS = 9;
/** 칸마다 아이템 또는 null */
export type Slots = (ItemKind | null)[];
/** 커피머신에서 이 거리(바닥 px) 안에서만 내릴 수 있어요. 클라이언트 판정(약 83px)보다 넉넉해요. */
export const BREW_RANGE_PX = 104;
/** 아이템 메시지 최소 간격(서버가 강제) */
export const ITEM_RATE = { brewMs: 1500, useMs: 400, selectMs: 40 };
export const emptySlots = (): Slots => Array.from({ length: HOTBAR_SLOTS }, () => null);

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

/** 방별 게시판 한도 */
export const BOARD_MAX_LEN = 300; // 글자 수(유니코드 글자 기준)
export const BOARD_MAX_LINES = 8;
export const BOARD_MAX_POSTS = 50; // 넘으면 오래된 글부터 지워요
/** 글 작성 속도 제한(연결별): 연달아 쓰는 최소 간격, 그리고 windowMs 안에 최대 count개 */
export const BOARD_RATE = { minGapMs: 2000, count: 5, windowMs: 60_000 };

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
  /** 지금 손에 든 아이템(선택한 칸). 없으면 생략 */
  held?: ItemKind;
}

export interface BoardPost {
  id: string;
  /** 작성자 연결의 id(서버가 정함). 내 글 표시용 */
  userId: string;
  /** 작성자 이름: 서버가 연결의 이름으로 넣어요(클라이언트가 보낸 값은 쓰지 않아요) */
  name: string;
  text: string;
  ts: number;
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
  /** 게시판 글쓰기. 작성자 이름·시각은 서버가 정해요. */
  | { t: "board_post"; text: string }
  /** 커피머신 앞에서 커피를 내려요. 서버가 거리·간격·빈 칸을 확인하고 핫바에 넣어 줘요. */
  | { t: "brew" }
  /** 핫바 칸 선택(0~8). 선택한 칸의 아이템이 손에 들려요. */
  | { t: "select"; slot: number }
  /** 가진 아이템 쓰기: drink = 마시기(사라짐), drop = 내려놓기(사라짐) */
  | { t: "item"; slot: number; act: ItemAction }
  | { t: "leave" };

// 서버 → 클라이언트
export type ServerMsg =
  /** 내 소지품(나에게만): 서버가 아는 진짜 값. 클라이언트는 이걸로 핫바를 그려요. */
  | { t: "inv"; slots: Slots; sel: number }
  /** 누가 손에 든 아이템이 바뀜(없으면 null) */
  | { t: "held"; id: string; item: ItemKind | null }
  /** 아이템을 썼을 때 보여 줄 효과(마시기·내려놓기) */
  | { t: "item_fx"; id: string; act: ItemAction; item: ItemKind }
  | { t: "welcome"; you: string; users: UserState[]; chat: ChatMessage[]; board: BoardPost[]; slots?: Slots; sel?: number }
  | { t: "joined"; user: UserState }
  | { t: "moved"; id: string; x: number; y: number; dir: Dir; moving: boolean }
  /** 서버가 이동을 거절했을 때(과속·벽 통과) 보낸 사람에게만: 서버가 아는 마지막 위치로 되돌려요 */
  | { t: "correct"; x: number; y: number }
  | { t: "chat"; msg: ChatMessage }
  | { t: "status"; id: string; status: Status }
  | { t: "emote"; id: string; emote: Emote }
  | { t: "timer"; id: string; timer: TimerState | null }
  | { t: "board_post"; post: BoardPost }
  | { t: "left"; id: string }
  | { t: "error"; code: "full" | "bad_join" | "name_taken" | "rate_limited" | "inv_full" | "bad_message" | "join_timeout"; message: string };

/**
 * 게시판 글 정리: 보이지 않는 문자·제어문자(줄바꿈 제외) 제거, 줄바꿈 통일, NFC 정규화, 줄 끝 공백 제거,
 * 빈 줄은 연속 1개까지만, 앞뒤 공백 제거, 줄 수·글자 수 제한. 비면 null. 서버와 클라이언트가 같이 써요.
 */
export function cleanPost(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const lines = stripInvisible(raw)
    .replace(/\r\n?|\u2028|\u2029|\u0085/g, "\n")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .normalize("NFC")
    .split("\n")
    .map((l) => l.replace(/[ \t\u00a0\u3000]+/g, " ").trim());
  const out: string[] = [];
  for (const l of lines) {
    if (l === "" && (out.length === 0 || out[out.length - 1] === "")) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  const text = out.slice(0, BOARD_MAX_LINES).join("\n");
  if (!text) return null;
  return [...text].slice(0, BOARD_MAX_LEN).join("").trimEnd();
}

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
