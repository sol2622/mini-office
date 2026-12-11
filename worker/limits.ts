// 방(Durable Object) 한도와 연결별 속도 제한. 순수 함수라서 소켓 attachment 값만 있으면 계산돼요.
export { STATUS_MIN_INTERVAL_MS } from "../src/shared/protocol";
import { ROOM_CAP } from "../src/shared/protocol";

export interface LimitEnv {
  /** 테스트용으로 줄일 수 있어요(wrangler dev --var). 배포 값은 코드 기본값. */
  JOIN_TIMEOUT_MS?: string;
  EMPTY_ROOM_TTL_MS?: string;
  BOARD_TTL_MS?: string;
}

export interface Limits {
  /** 연결 후 이 시간 안에 join 하지 않으면 끊어요. */
  joinTimeoutMs: number;
  /** 마지막 소켓이 나간 뒤 이 시간이 지나면 방 저장소를 지워요(다시 들어오면 취소). */
  emptyRoomTtlMs: number;
  /** 아직 join 하지 않은 소켓까지 포함한 동시 연결 수 상한(정원 + 여유분). 넘으면 503. */
  connectionCap: number;
  /** 게시판 글을 보관하는 기간. 방이 비어도 이 기간까지는 게시판을 유지해요. */
  boardTtlMs: number;
}

export const DEFAULT_JOIN_TIMEOUT_MS = 10_000;
export const DEFAULT_EMPTY_ROOM_TTL_MS = 10 * 60_000;
export const DEFAULT_BOARD_TTL_MS = 30 * 24 * 3600_000;
export const CONNECTION_SLACK = 10;

function num(v: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(v);
  return v !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function limitsFromEnv(env: LimitEnv): Limits {
  return {
    joinTimeoutMs: num(env.JOIN_TIMEOUT_MS, DEFAULT_JOIN_TIMEOUT_MS, 500, 60_000),
    emptyRoomTtlMs: num(env.EMPTY_ROOM_TTL_MS, DEFAULT_EMPTY_ROOM_TTL_MS, 500, 24 * 3600_000),
    connectionCap: ROOM_CAP + CONNECTION_SLACK,
    boardTtlMs: num(env.BOARD_TTL_MS, DEFAULT_BOARD_TTL_MS, 1000, 365 * 24 * 3600_000),
  };
}

// ---- 연결별 메시지 속도 제한(토큰 버킷 + 위반 점수) ----
/** 버킷 크기(순간 허용량). 정상 클라이언트는 이동 ~10/s + 가끔 채팅·이모트라서 여유가 커요. */
export const BUCKET_CAPACITY = 40;
/** 초당 채워지는 토큰. 정상 이동(10/s)의 2배. */
export const BUCKET_REFILL_PER_SEC = 20;
/** 위반 점수가 이 값에 닿으면 소켓을 끊어요. 점수는 초당 STRIKE_DECAY_PER_SEC 씩 줄어요. */
export const STRIKE_LIMIT = 30;
export const STRIKE_DECAY_PER_SEC = 1;
/** 점수: 버킷이 빈 채 온 메시지 / 잘못된 메시지 / 거절된 이동(correct) / 입장 중복 시도 / 도배·상태 연타 */
/** boardSpam: 게시판 글을 너무 자주/많이 쓰려 할 때 */
export const STRIKE = { overflow: 1, malformed: 2, rejectedMove: 1, repeatJoin: 5, throttled: 1, boardSpam: 4 } as const;

export interface RateState {
  tokens: number;
  tokenAt: number;
  strikes: number;
  strikeAt: number;
}

export const newRateState = (now: number): RateState => ({ tokens: BUCKET_CAPACITY, tokenAt: now, strikes: 0, strikeAt: now });

/** 메시지 하나를 받을 때마다 호출. 토큰이 없으면 false(버려야 해요). */
export function takeToken(r: RateState, now: number): boolean {
  const dt = Math.max(0, now - r.tokenAt) / 1000;
  r.tokens = Math.min(BUCKET_CAPACITY, r.tokens + dt * BUCKET_REFILL_PER_SEC);
  r.tokenAt = now;
  if (r.tokens < 1) return false;
  r.tokens -= 1;
  return true;
}

/** 위반 점수를 더하고, 끊어야 하면 true. */
export function addStrike(r: RateState, points: number, now: number): boolean {
  const dt = Math.max(0, now - r.strikeAt) / 1000;
  r.strikes = Math.max(0, r.strikes - dt * STRIKE_DECAY_PER_SEC) + points;
  r.strikeAt = now;
  return r.strikes >= STRIKE_LIMIT;
}

/**
 * 다음 alarm 시각. 후보가 없으면 null.
 * - join 하지 않은 소켓마다 connectedAt + joinTimeoutMs
 * - 소켓이 하나도 없으면 emptyAt + emptyRoomTtlMs
 */
export function nextAlarmAt(
  unjoinedConnectedAt: number[],
  openSockets: number,
  emptyAt: number | undefined,
  limits: Pick<Limits, "joinTimeoutMs" | "emptyRoomTtlMs">,
): number | null {
  const c: number[] = unjoinedConnectedAt.map((t) => t + limits.joinTimeoutMs);
  if (openSockets === 0 && emptyAt !== undefined) c.push(emptyAt + limits.emptyRoomTtlMs);
  return c.length ? Math.min(...c) : null;
}
