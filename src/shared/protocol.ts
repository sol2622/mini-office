import { stripInvisible } from "./text";
import type { AvatarConfig } from "./avatar";
import type { Furniture, FurnitureOp, MapId, StationId } from "./map";

export type { StationId };

export type Status = "focus" | "away" | "chat";
export const STATUSES: readonly Status[] = ["focus", "away", "chat"];
export const STATUS_LABEL: Record<Status, string> = { focus: "집중 중", away: "자리 비움", chat: "대화 가능" };
export const STATUS_DESC: Record<Status, string> = {
  focus: "작업에 몰입하고 있어요. 급한 일이 아니라면 방해하지 말아 주세요.",
  chat: "가볍게 말을 걸어도 좋아요.",
  away: "잠시 자리를 비웠어요.",
};

/** 작업실 멤버 목록에 보여 주는 말. 대화가능, 집중중, 자리비움 또는 오프라인. */
export function memberPresenceLabel(status: Status | "offline"): string {
  if (status === "offline") return "오프라인";
  if (status === "away") return "자리비움";
  if (status === "focus") return "집중중";
  return "대화가능";
}

export type Emote = "wave" | "heart" | "clap" | "anger" | "swear" | "coffee";
export const EMOTES: readonly Emote[] = ["wave", "heart", "clap", "anger", "swear", "coffee"];
export const EMOTE_LABEL: Record<Emote, string> = { wave: "손 흔들기", heart: "하트", clap: "박수", anger: "분노", swear: "분노", coffee: "커피" };
/** 하단 이모지 목록에 들어가는 반응. 커피 들기는 여기 없어요. */
export const REACTION_EMOTES = ["wave", "heart", "clap", "anger"] as const;
export type ReactionEmote = (typeof REACTION_EMOTES)[number];
/** 비속어 이모지가 번갈아 그리는 검열 문구. 0 또는 1. */
export const SWEAR_MARKS = ["#%^&$", "ㅅ#%^@"] as const;
export type SwearMark = 0 | 1;

/** 손에 든 물건. null = 맨손. 핫바 칸은 커피 두 잔만이고, 푸드트럭 음식은 손에만 들려요. */
export type HeldItem = "americano" | "iced" | "icecream" | "hotdog" | null;
export const HELD_KINDS = ["americano", "iced", "icecream", "hotdog"] as const;
export type HeldKind = (typeof HELD_KINDS)[number];
/** 핫바에 들어가는 커피 */
export type CoffeeKind = "americano" | "iced";
export const HELD_LABEL: Record<HeldKind, string> = {
  americano: "아메리카노",
  iced: "아이스 아메리카노",
  icecream: "아이스크림",
  hotdog: "핫도그",
};
export function isHeldKind(v: unknown): v is HeldKind {
  return v === "americano" || v === "iced" || v === "icecream" || v === "hotdog";
}
export function isCoffeeKind(v: unknown): v is CoffeeKind {
  return v === "americano" || v === "iced";
}

/**
 * 판매 가격(원). 카페 커피는 2원.
 * 푸드트럭 가격은 아직 확정되지 않아서 카페와 같게 2원으로 둡니다.
 */
export const MENU_PRICE = 2;
/**
 * 직원이 한 잔(또는 한 개)을 전달할 때마다 받는 돈.
 * 푸드트럭 수당도 아직 확정되지 않아서 카페와 같게 1원으로 둡니다.
 */
export const MENU_WAGE = 1;
/** 커피를 마시면 이 시간 동안만 이동 속도가 올라요. 푸드트럭 음식에는 적용하지 않아요. */
export const COFFEE_BUFF_MS = 5 * 60 * 1000;
/** 커피를 마셨을 때 이동 속도 증가(5%). 신발·탈것 배율에 곱해요. */
export const COFFEE_SPEED = 0.05;

/** 타고 있는 이동 수단. 없으면 걷거나 신발만 신어요. 구매 목록은 브라우저에만 있어요. */
export const RIDE_IDS = ["board", "inline", "bicycle", "ebike", "motorcycle", "cybertruck"] as const;
export type RideId = (typeof RIDE_IDS)[number];
export function isRideId(v: unknown): v is RideId {
  return v === "board" || v === "inline" || v === "bicycle" || v === "ebike" || v === "motorcycle" || v === "cybertruck";
}

export function isStation(v: unknown): v is StationId {
  return v === "cafe" || v === "icecream" || v === "hotdog";
}

/** 그 판매대에서 파는 물건인지 */
export function stationSells(station: StationId, item: HeldKind): boolean {
  if (station === "cafe") return isCoffeeKind(item);
  return item === station;
}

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
 * 신발이 1.2배일 때 여유는 1.3이었어요. 사이버트럭은 기본의 2배이고 커피를 마시면 2.1배라, 그 속도가 되돌려지지 않게 여유를 2.4로 올렸어요.
 */
export const MOVE_SLACK = 2.4;
export const MOVE_BUDGET_CAP_PX = 120;
export const MOVE_BUDGET_REFILL_PX_PER_MS = (MOVE_SPEED * MOVE_SLACK) / 1000;
/** 한 번의 move 메시지로 옮길 수 있는 최대 거리(바닥 px). 100ms 동안 2.1배(약 25px)가 들어가게 32. */
export const MOVE_MAX_STEP_PX = 32;
/** status 메시지 최소 간격(서버가 강제, 클라이언트는 이 간격을 지켜 보내요) */
export const STATUS_MIN_INTERVAL_MS = 500;
export const CHAT_RATE = { count: 5, windowMs: 5000 };
/** DM도 전체 채팅과 같은 속도 제한을 써요(연결별). */
export const DM_RATE = CHAT_RATE;
/** 친구 DM을 다시 접속해도 보여 주는 기간. */
export const DM_KEEP_MS = 90 * 24 * 60 * 60 * 1000;

/** 방별 게시판 한도 */
export const BOARD_MAX_LEN = 300; // 글자 수(유니코드 글자 기준)
export const BOARD_MAX_LINES = 8;
export const BOARD_MAX_POSTS = 50; // 넘으면 오래된 글부터 지워요
/** 글 작성 속도 제한(연결별): 연달아 쓰는 최소 간격, 그리고 windowMs 안에 최대 count개 */
export const BOARD_RATE = { minGapMs: 2000, count: 5, windowMs: 60_000 };
/** 편집 속도 제한(연결별 토큰): 한 번에 최대 capacity 번, 초당 refillPerSec 번씩 다시 차요. 되돌리기는 resetGapMs 간격. */
export const EDIT_RATE = { capacity: 20, refillPerSec: 4, resetGapMs: 5000 };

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
  /** 지금 있는 맵(기본 오피스) */
  mapId?: MapId;
  /** 뽀모도로 타이머가 돌고 있으면 */
  timer?: TimerState;
  /** 손에 든 물건(없으면 맨손) */
  held?: HeldItem;
  /** 타고 있는 탈것. 접속 중에만 기억하고 저장소에는 적지 않아요. */
  ride?: RideId | null;
}

/** 개인 글(오늘 목표·할 일·일정). 서버는 저장본을 고치지 않고 그대로 돌려줘요. */
export interface PersonalNotes {
  goal: string;
  todos: { id: string; text: string; done: boolean; date: string; categoryId?: string }[];
  categories: { id: string; name: string }[];
  events: { id: string; date: string; title: string; time?: string }[];
}

const NOTE_DATE = /^\d{4}-\d{2}-\d{2}$/;

function noteText(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  return [...v].length <= max ? v : null;
}

/**
 * 저장된 개인 글을 그대로 읽어요. 글자를 자르거나 다시 쓰지 않아요.
 * 모양이 깨진 값만 거절해요.
 */
export function readNotes(raw: unknown): PersonalNotes | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<PersonalNotes>;
  const goal = noteText(o.goal, 200);
  if (goal === null || !Array.isArray(o.todos) || !Array.isArray(o.events)) return null;
  if (o.todos.length > 200 || o.events.length > 200) return null;
  const categories: PersonalNotes["categories"] = [{ id: "default", name: "기본" }];
  const categoryIds = new Set(["default"]);
  if (o.categories != null) {
    if (!Array.isArray(o.categories) || o.categories.length > 20) return null;
    for (const item of o.categories) {
      if (!item || typeof item !== "object") return null;
      const row = item as PersonalNotes["categories"][number];
      const id = noteText(row.id, 40);
      const name = noteText(row.name, 24);
      if (!id || !name?.trim()) return null;
      if (categoryIds.has(id)) continue;
      categoryIds.add(id);
      categories.push({ id, name: name.trim() });
    }
  }
  const todos: PersonalNotes["todos"] = [];
  for (const t of o.todos) {
    if (!t || typeof t !== "object") return null;
    const row = t as Partial<PersonalNotes["todos"][number]>;
    const id = noteText(row.id, 40);
    const text = noteText(row.text, 200);
    const date = noteText(row.date, 10);
    if (!id || text === null || !date || !NOTE_DATE.test(date) || typeof row.done !== "boolean") return null;
    const categoryId = typeof row.categoryId === "string" && categoryIds.has(row.categoryId) ? row.categoryId : "default";
    todos.push({ id, text, done: row.done, date, categoryId });
  }
  const events: PersonalNotes["events"] = [];
  for (const e of o.events) {
    if (!e || typeof e !== "object") return null;
    const row = e as Partial<PersonalNotes["events"][number]>;
    const id = noteText(row.id, 40);
    const title = noteText(row.title, 200);
    const date = noteText(row.date, 10);
    if (!id || title === null || !date || !NOTE_DATE.test(date)) return null;
    const ev: PersonalNotes["events"][number] = { id, date, title };
    if (row.time != null) {
      const time = noteText(row.time, 8);
      if (!time) return null;
      ev.time = time;
    }
    events.push(ev);
  }
  return { goal, todos, categories, events };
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

/** 이 방에 한 번이라도 들어온 사람. 지금 접속 중이 아니어도 멤버 목록에 남아요. */
export interface RoomMember {
  name: string;
  avatar: AvatarConfig;
}

/** 친구 DM. 방 전체에 브로드캐스트하지 않고 상대(와 보낸 사람)에게만 가요. */
export interface DmMessage {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  /** 받는 사람 이름. 다시 접속해도 같은 대화로 이어져요. */
  toName: string;
  text: string;
  ts: number;
}

// 클라이언트 → 서버
export type ClientMsg =
  | { t: "join"; name: string; avatar: AvatarConfig; sid?: string }
  | { t: "move"; x: number; y: number; dir: Dir; moving: boolean }
  | { t: "chat"; text: string }
  /** 친구에게만 보이는 DM. toId는 접속 중인 상대 id, toName은 나간 친구 이름. */
  | { t: "dm"; text: string; toId?: string; toName?: string }
  | { t: "status"; status: Status }
  | { t: "emote"; emote: Emote; mirror?: boolean; mark?: SwearMark }
  /** 손에 든 물건 바꾸기(맨손이면 null) */
  | { t: "hold"; item: HeldItem }
  /** 타고 있는 탈것. null이면 내려요. 구매 여부는 브라우저가 갖고, 서버는 보여주는 용으로만 옮겨요. */
  | { t: "ride"; ride: RideId | null }
  /** 포탈로 맵 이동 */
  | { t: "warp"; mapId: MapId }
  /** 개인 뽀모도로: 시작할 때(단계가 바뀔 때)만 한 번 보내요. ms = 이 단계의 남은 시간. 끝났거나 멈추면 phase "off". */
  | { t: "timer"; phase: TimerPhase | "off"; ms?: number }
  /** 게시판 글쓰기. 작성자 이름·시각은 서버가 정해요. */
  | { t: "board_post"; text: string }
  /** 내가 쓴 게시글 지우기. id는 그 글의 id. */
  | { t: "board_delete"; id: string }
  /** 오늘 목표·할 일·일정. 이 사람 이름으로 서버에 그대로 저장해요. */
  | ({ t: "notes" } & PersonalNotes)
  /** 편집 모드: 가구 추가·옮기기·돌리기·지우기(누구나 할 수 있어요. 서버가 종류·범위·방향·크기·겹침·속도를 검사해요) */
  | { t: "furn"; mapId: MapId; edit: FurnitureOp }
  /** 편집 모드: 이 맵을 처음 배치로 되돌리기 */
  | { t: "furn_reset"; mapId: MapId }
  /** 판매대 근무. on=false 면 어디서든 그만둘 수 있어요. */
  | { t: "duty"; station: StationId; on: boolean }
  /** 직원이 있을 때 그 직원에게 주문 */
  | { t: "order"; station: StationId; item: HeldKind }
  /** 관리자 모드: 이 이름의 지금 연결을 끊어요(자기 자신은 안 돼요). 비밀번호는 없고, 방에 들어온 사람이면 보낼 수 있어요. */
  | { t: "kick"; name: string }
  /** 관리자 모드: 이 이름을 방 멤버 명단(roster)에서 지우고, 접속 중이면 연결도 끊어요(자기 자신은 안 돼요). */
  | { t: "member_delete"; name: string }
  | { t: "leave" };

// 서버 → 클라이언트
export type ServerMsg =
  | { t: "welcome"; you: string; users: UserState[]; chat: ChatMessage[]; board: BoardPost[]; layouts?: Partial<Record<MapId, Furniture[]>>; notes: PersonalNotes | null; members: RoomMember[]; dms: DmMessage[] }
  /** 맵 배치가 바뀌었어요(전체 목록). custom=false 면 처음 배치. by = 바꾼 사람 id, changed = 바뀐 가구 id */
  | { t: "layout"; mapId: MapId; furniture: Furniture[]; custom: boolean; by?: string; changed?: string }
  /** 멤버 명단이 바뀌었어요(삭제 뒤). 같은 방 모두에게. */
  | { t: "members"; members: RoomMember[] }
  | { t: "joined"; user: UserState }
  | { t: "moved"; id: string; x: number; y: number; dir: Dir; moving: boolean }
  /** 서버가 이동을 거절했을 때(과속·벽 통과) 보낸 사람에게만: 서버가 아는 마지막 위치로 되돌려요 */
  | { t: "correct"; x: number; y: number }
  | { t: "chat"; msg: ChatMessage }
  | { t: "dm"; msg: DmMessage }
  | { t: "status"; id: string; status: Status }
  | { t: "emote"; id: string; emote: Emote; mirror?: boolean; mark?: SwearMark }
  | { t: "hold"; id: string; item: HeldItem }
  | { t: "ride"; id: string; ride: RideId | null }
  | { t: "warped"; id: string; mapId: MapId; x: number; y: number }
  | { t: "timer"; id: string; timer: TimerState | null }
  | { t: "board_post"; post: BoardPost }
  /** 글이 지워졌어요. 같은 방 모두에게. */
  | { t: "board_delete"; id: string }
  | { t: "left"; id: string }
  /** 판매대 근무자. userId가 null이면 그 자리는 비어요. 접속 중 기억만 하고 저장소에는 안 적어요. */
  | { t: "duty"; station: StationId; userId: string | null; name?: string }
  /** 직원에게 주문한 손님에게만: 이 가격을 내고 물건을 받아요 */
  | { t: "served"; station: StationId; item: HeldKind; price: number; staffId?: string }
  /** 전달한 직원에게만: 수당 */
  | { t: "wage"; station: StationId; amount: number; item: HeldKind }
  | { t: "error"; code: "full" | "bad_join" | "name_taken" | "rate_limited" | "bad_message" | "join_timeout" | "edit_rejected" | "order_rejected" | "admin_rejected"; message: string };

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
