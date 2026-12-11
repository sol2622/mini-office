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

export interface UserState {
  id: string;
  name: string;
  avatar: AvatarConfig;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  status: Status;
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
