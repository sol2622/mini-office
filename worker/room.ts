import { DurableObject } from "cloudflare:workers";
import {
  STATUS_MIN_INTERVAL_MS,
  STRIKE,
  addStrike,
  limitsFromEnv,
  newRateState,
  nextAlarmAt,
  takeToken,
  type LimitEnv,
  type RateState,
} from "./limits";
import { parseAvatar, validateName, type AvatarConfig } from "../src/shared/avatar";
import { nameKey } from "../src/shared/text";
import { testFurniture } from "../src/shared/testLayout";
import {
  FOOT_HALF_H,
  FOOT_HALF_W,
  MAP_IDS,
  SPAWN_POINTS,
  TILE,
  WORLD_H,
  WORLD_W,
  applyFurnitureEdit,
  buildMapDef,
  getMap,
  isMapId,
  LAYOUT_LOCKED,
  layoutPatchFromList,
  readStoredLayout,
  resolveLayout,
  safeSpawn,
  segmentWalkable,
  seatAt,
  walkable,
  type Furniture,
  type LayoutPatch,
  type MapDef,
  type MapId,
} from "../src/shared/map";
import {
  BOARD_MAX_POSTS,
  BOARD_RATE,
  CHAT_RATE,
  DM_KEEP_MS,
  DM_RATE,
  DIRS,
  EDIT_RATE,
  EMOTES,
  isRideId,
  MOVE_BUDGET_CAP_PX,
  MOVE_BUDGET_REFILL_PX_PER_MS,
  MOVE_MAX_STEP_PX,
  POMO_MAX_MS,
  POMO_MIN_MS,
  ROOM_CAP,
  TIMER_MIN_INTERVAL_MS,
  TIMER_PHASES,
  STATUSES,
  cleanChat,
  cleanPost,
  readNotes,
  type BoardPost,
  type PersonalNotes,
  type ChatMessage,
  type ClientMsg,
  type DmMessage,
  type RoomMember,
  type ServerMsg,
  type TimerPhase,
  type TimerState,
  type UserState,
} from "../src/shared/protocol";

/** 소켓마다 붙여 두는 상태. 하이버네이션에서 깨어나도 남아 있어요(2KB 이하). */
interface Attachment {
  joined: boolean;
  /** 연결된 시각(ms). join 타임아웃 alarm 계산에 써요. */
  connectedAt: number;
  /** 클라이언트가 페이지마다 만든 임의 문자열. 같은 탭이 끊겼다 다시 붙을 때 남은 옛 연결을 대신하게 해 줘요(공개하지 않아요). */
  sid?: string;
  /** leave 했거나 한도 초과로 닫는 중이면 true. 이후 메시지는 모두 무시해요. */
  closing?: boolean;
  user?: UserState;
  /** 이동 거리 예산(px)과 마지막으로 계산한 시각 */
  moveBudget?: number;
  lastMoveAt: number;
  chatTimes: number[];
  lastEmoteAt: number;
  lastHoldAt?: number;
  lastRideAt?: number;
  lastWarpAt?: number;
  lastStatusAt: number;
  /** 뽀모도로: 이 연결 사람의 타이머 종료 시각(서버 시계, ms). 다른 사람에게는 남은 시간만 보여 줘요. */
  timer?: { phase: TimerPhase; endsAt: number };
  lastTimerAt?: number;
  /** 게시판 글을 쓴 시각들(최근 BOARD_RATE.windowMs 안) */
  postTimes?: number[];
  /** 편집 속도 제한 토큰과 마지막 계산 시각, 마지막 되돌리기 시각 */
  editTokens?: number;
  editAt?: number;
  lastResetAt?: number;
  rate: RateState;
}

const CLOSE_JOIN_TIMEOUT = 4002;
const CLOSE_RATE_LIMITED = 4008;
const CLOSE_NAME_TAKEN = 4003;
/** 서버 구간 검사에서 발 상자를 키우는 여유(px) */
const SERVER_FOOT_TOLERANCE = 0;
/** storage에 적어 두는, 방이 비기 시작한 시각 */
const EMPTY_AT_KEY = "emptyAt";
/** 방별 게시판(글 배열). 배포나 빈 방 정리로 글을 고치거나 지우지 않아요. 작성자만 지울 수 있어요. */
const BOARD_KEY = "board";
/** 이름별 개인 글. 코드가 바뀌어도 이 값을 다시 쓰지 않아요. */
const notesKey = (name: string) => "notes:" + nameKey(name);
/** 한 번이라도 들어온 사람. 나가도 지우지 않아요. */
const ROSTER_KEY = "roster";
/** 친구 DM. 90일이 지난 것만 지워요. 빈 방 정리로 지우지 않아요. */
const DMS_KEY = "dms";
const DM_MAX = 400;

interface RosterRow {
  name: string;
  avatar: AvatarConfig;
  seen: number;
}

interface StoredDm {
  id: string;
  fromName: string;
  toName: string;
  text: string;
  ts: number;
}
/** 맵별 편집된 가구 배치(편집한 적 없으면 키가 없고 기본 배치를 써요). 빈 방 정리에도 지우지 않아요. */
const layoutKey = (m: MapId) => "layout:" + m;

const MAX_MSG_BYTES = 4096;
const CLOSE_REPLACED = 4004;
/** 관리자 모드에서 강퇴·삭제되어 끊긴 연결. 클라이언트는 다시 붙지 않아요. */
const CLOSE_KICKED = 4005;
const SID_RE = /^[A-Za-z0-9-]{8,64}$/;

export class OfficeRoom extends DurableObject<LimitEnv> {
  private board: BoardPost[] | null = null;
  private roster: RosterRow[] | null = null;
  private dms: StoredDm[] | null = null;
  /** 편집된 배치(맵별, 없으면 기본). null = 아직 저장소에서 안 읽음 */
  private layouts: Partial<Record<MapId, LayoutPatch>> | null = null;
  private mapDefs: Partial<Record<MapId, MapDef>> = {};
  private testRoom: boolean | null = null;
  constructor(ctx: DurableObjectState, env: LimitEnv) {
    super(ctx, env);
    // 하트비트: 클라이언트가 보내는 "ping"에는 런타임이 DO를 깨우지 않고 바로 "pong"으로 답해요.
    // 그래서 webSocketMessage를 거치지 않아 속도 제한(토큰)·잘못된 메시지 벌점에 걸리지 않아요.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/test/ws") {
      this.testRoom = true;
      await this.ctx.storage.put("assetTestRoom", true);
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    // join 하지 않은 연결도 세요: 정원 + 여유분을 넘으면 새 연결을 받지 않아요.
    const limits = limitsFromEnv(this.env);
    if (this.openSockets().length >= limits.connectionCap) {
      return new Response("방이 가득 찼어요. 잠시 후 다시 시도해 주세요.", { status: 503, headers: { "Retry-After": "10" } });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // 하이버네이션 API: 메시지가 없을 땐 DO가 메모리에서 내려가도 연결이 유지돼요.
    this.ctx.acceptWebSocket(server);
    const now = Date.now();
    const att: Attachment = { joined: false, connectedAt: now, lastMoveAt: 0, chatTimes: [], lastEmoteAt: 0, lastStatusAt: 0, rate: newRateState(now) };
    server.serializeAttachment(att);
    await this.reschedule();
    return new Response(null, { status: 101, webSocket: client });
  }

  /** 닫히는 중이 아닌 소켓 */
  private openSockets(except?: ReadonlySet<WebSocket> | WebSocket): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => {
      if (ws === except || (except instanceof Set && except.has(ws))) return false;
      if (this.att(ws).closing) return false;
      return ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING;
    });
  }

  /**
   * alarm 하나로 두 가지를 처리해요: ① join 하지 않은 소켓의 타임아웃 ② 빈 방 저장소 정리.
   * 상태가 바뀔 때마다(연결, join, 종료) 호출해서 다음 alarm 시각을 다시 계산해요.
   * `gone`은 방금 닫은/닫히는 소켓(아직 목록에 남아 있을 수 있어요).
   */
  private async reschedule(gone?: ReadonlySet<WebSocket> | WebSocket) {
    const limits = limitsFromEnv(this.env);
    const open = this.openSockets(gone);
    const unjoined = open.filter((ws) => !this.att(ws)?.joined).map((ws) => this.att(ws)?.connectedAt ?? Date.now());
    let emptyAt = await this.ctx.storage.get<number>(EMPTY_AT_KEY);
    if (open.length === 0 && emptyAt === undefined) {
      emptyAt = Date.now();
      await this.ctx.storage.put(EMPTY_AT_KEY, emptyAt);
    } else if (open.length > 0 && emptyAt !== undefined) {
      emptyAt = undefined; // 다시 들어왔으니 정리 취소
      await this.ctx.storage.delete(EMPTY_AT_KEY);
    }
    const at = nextAlarmAt(unjoined, open.length, emptyAt, limits);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(Math.max(at, Date.now() + 50));
  }

  async alarm() {
    const limits = limitsFromEnv(this.env);
    const now = Date.now();
    const gone = new Set<WebSocket>();
    for (const ws of this.openSockets()) {
      const a = this.att(ws);
      if (a && !a.joined && now >= a.connectedAt + limits.joinTimeoutMs) {
        gone.add(ws);
        this.send(ws, { t: "error", code: "join_timeout", message: "입장 시간이 지나서 연결을 끊었어요." });
        this.closeSocket(ws, CLOSE_JOIN_TIMEOUT, "join_timeout");
      }
    }
    const open = this.openSockets(gone);
    if (open.length === 0) {
      const emptyAt = await this.ctx.storage.get<number>(EMPTY_AT_KEY);
      if (emptyAt !== undefined && now >= emptyAt + limits.emptyRoomTtlMs) {
        // 채팅만 지워요. 게시글은 쓴 사람이 지울 때까지 그대로 둡니다.
        await this.ctx.storage.deleteAlarm();
        await this.ctx.storage.delete(["chat", EMPTY_AT_KEY]);
        return;
      }
      if (emptyAt === undefined && gone.size === 0) {
        const board = await this.loadBoard();
        if (board.length) return;
      }
    }
    await this.reschedule(gone);
  }

  private closeSocket(ws: WebSocket, code: number, reason: string) {
    try {
      const a = this.att(ws);
      if (a) {
        a.closing = true;
        ws.serializeAttachment(a);
      }
      if (a?.joined) this.handleGone(ws);
      ws.close(code, reason);
    } catch {
      /* 이미 닫힌 소켓 */
    }
  }

  /** 위반 점수를 더하고 한도를 넘으면 끊어요. 끊었으면 true. */
  private strike(ws: WebSocket, a: Attachment, points: number, now: number): boolean {
    const over = addStrike(a.rate, points, now);
    if (over) {
      this.send(ws, { t: "error", code: "rate_limited", message: "메시지를 너무 빨리 보내서 연결을 끊었어요." });
      this.closeSocket(ws, CLOSE_RATE_LIMITED, "rate_limited");
      void this.reschedule(ws);
      return true;
    }
    ws.serializeAttachment(a);
    return false;
  }

  private att(ws: WebSocket): Attachment {
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!a) return { joined: false, connectedAt: Date.now(), closing: true, lastMoveAt: 0, chatTimes: [], lastEmoteAt: 0, lastStatusAt: 0, rate: newRateState(Date.now()) };
    // 이전 버전에서 만든 attachment에는 새 필드가 없을 수 있어요.
    a.connectedAt ??= Date.now();
    a.lastStatusAt ??= 0;
    a.rate ??= newRateState(Date.now());
    return a;
  }

  /** 남은 시간이 있는 타이머만 공개용 형태(남은 ms)로 붙여요. 끝난 타이머는 없는 것으로 봐요. */
  private timerOf(a: Attachment, now = Date.now()): TimerState | undefined {
    if (!a.timer || a.timer.endsAt <= now) return undefined;
    return { phase: a.timer.phase, left: a.timer.endsAt - now };
  }

  private withTimer(a: Attachment, user: UserState): UserState {
    const timer = this.timerOf(a);
    return timer ? { ...user, timer } : user;
  }

  private joinedSockets(): { ws: WebSocket; user: UserState }[] {
    const out: { ws: WebSocket; user: UserState }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = this.att(ws);
      if (a?.joined && a.user) out.push({ ws, user: this.withTimer(a, a.user) });
    }
    return out;
  }

  private send(ws: WebSocket, msg: ServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* 이미 닫힌 소켓 */
    }
  }

  private broadcast(msg: ServerMsg, except?: WebSocket) {
    const data = JSON.stringify(msg);
    for (const { ws } of this.joinedSockets()) {
      if (ws === except) continue;
      try {
        ws.send(data);
      } catch {
        /* ignore */
      }
    }
  }

  /** 같은 방에 들어와 있는 사람 id로 소켓을 찾아요. */
  private socketByUserId(id: string): WebSocket | null {
    for (const { ws, user } of this.joinedSockets()) {
      if (user.id === id) return ws;
    }
    return null;
  }

  /** 게시판을 읽어요. 저장된 글자 그대로 돌려주고, 시간이 지나도 지우지 않아요. 글은 오래된 순서예요. */
  private async loadBoard(): Promise<BoardPost[]> {
    if (!this.board) this.board = (await this.ctx.storage.get<BoardPost[]>(BOARD_KEY)) ?? [];
    return this.board;
  }

  private async saveBoard(board: BoardPost[]) {
    this.board = board;
    if (board.length) await this.ctx.storage.put(BOARD_KEY, board);
    else await this.ctx.storage.delete(BOARD_KEY);
  }

  /** 이 사람 이름으로 저장된 글을 그대로 읽어요. 없으면 null. 저장값은 건드리지 않아요. */
  private async loadNotes(name: string): Promise<PersonalNotes | null> {
    return readNotes(await this.ctx.storage.get(notesKey(name)));
  }

  /** 이 방에 들어왔던 사람. 깨진 항목은 건너뛰고, 저장본은 다시 쓰지 않아요. */
  private async loadRoster(): Promise<RosterRow[]> {
    if (this.roster) return this.roster;
    const raw = (await this.ctx.storage.get<unknown[]>(ROSTER_KEY)) ?? [];
    const rows: RosterRow[] = [];
    if (Array.isArray(raw)) {
      for (const row of raw) {
        if (!row || typeof row !== "object") continue;
        const o = row as { name?: unknown; avatar?: unknown; seen?: unknown };
        const name = typeof o.name === "string" ? validateName(o.name) : null;
        const avatar = parseAvatar(o.avatar);
        if (!name?.ok || !avatar) continue;
        rows.push({ name: name.name, avatar, seen: typeof o.seen === "number" && Number.isFinite(o.seen) ? o.seen : 0 });
      }
    }
    this.roster = rows;
    return rows;
  }

  private async rememberMember(name: string, avatar: AvatarConfig, seen: number) {
    const key = nameKey(name);
    const next = (await this.loadRoster()).filter((m) => nameKey(m.name) !== key);
    next.push({ name, avatar, seen });
    next.sort((a, b) => b.seen - a.seen);
    this.roster = next.slice(0, 100);
    await this.ctx.storage.put(ROSTER_KEY, this.roster);
  }

  private membersOf(rows: RosterRow[]): RoomMember[] {
    return rows.map((m) => ({ name: m.name, avatar: m.avatar }));
  }

  private isStoredDm(row: unknown): row is StoredDm {
    if (!row || typeof row !== "object") return false;
    const o = row as Partial<StoredDm>;
    return typeof o.id === "string" && typeof o.fromName === "string" && typeof o.toName === "string" && typeof o.text === "string" && typeof o.ts === "number";
  }

  /** 90일이 지난 DM은 버리고, 남은 것을 그대로 돌려줘요. */
  private async loadDms(now: number): Promise<StoredDm[]> {
    if (!this.dms) {
      const raw = (await this.ctx.storage.get<unknown[]>(DMS_KEY)) ?? [];
      this.dms = Array.isArray(raw) ? raw.filter((row) => this.isStoredDm(row)) : [];
    }
    const cutoff = now - DM_KEEP_MS;
    const fresh = this.dms.filter((d) => d.ts >= cutoff).slice(-DM_MAX);
    if (fresh.length !== this.dms.length) {
      this.dms = fresh;
      await this.ctx.storage.put(DMS_KEY, fresh);
    }
    return this.dms;
  }

  private dmsFor(name: string, all: StoredDm[], online: Map<string, string>): DmMessage[] {
    const key = nameKey(name);
    return all
      .filter((d) => nameKey(d.fromName) === key || nameKey(d.toName) === key)
      .map((d) => ({
        id: d.id,
        fromId: online.get(nameKey(d.fromName)) ?? "",
        fromName: d.fromName,
        toId: online.get(nameKey(d.toName)) ?? "",
        toName: d.toName,
        text: d.text,
        ts: d.ts,
      }));
  }

  /** 편집 차이(맵별). 예전 전체 목록은 읽을 때 차이로 바꾸고, 손대지 않은 가구는 기본 배치를 따라요. */
  private async loadLayouts(): Promise<Partial<Record<MapId, LayoutPatch>>> {
    if (!this.layouts) {
      const out: Partial<Record<MapId, LayoutPatch>> = {};
      for (const m of MAP_IDS) {
        const v = await this.ctx.storage.get<unknown>(layoutKey(m));
        const read = readStoredLayout(v, m);
        // 가구 배열로 저장돼 있던 방은, 사용자가 바꾼 것만 남기고 다시 적어요. 다른 저장 값은 지우지 않아요.
        if (read.rewrite === "legacy") {
          if (read.patch) await this.ctx.storage.put(layoutKey(m), read.patch);
          else await this.ctx.storage.delete(layoutKey(m));
        }
        if (read.patch) out[m] = read.patch;
      }
      this.layouts = out;
      this.mapDefs = {};
    }
    return this.layouts;
  }

  /** 이 방의 맵 정의(충돌·자리). 편집 차이가 있으면 기본 배치 위에 덮어서 만들어요. */
  private async mapDef(mapId: MapId): Promise<MapDef> {
    const layouts = await this.loadLayouts();
    if (this.testRoom === null) this.testRoom = (await this.ctx.storage.get<boolean>("assetTestRoom")) === true;
    let d = this.mapDefs[mapId];
    if (!d) {
      d = this.testRoom && mapId === "office" ? buildMapDef("office", testFurniture()) : layouts[mapId] ? buildMapDef(mapId, resolveLayout(mapId, layouts[mapId]!)) : getMap(mapId);
      this.mapDefs[mapId] = d;
    }
    return d;
  }

  /** 배치를 바꾸고(저장·캐시) 모두에게 알려요. 바뀐 배치 때문에 막힌 칸에 선 사람은 가까운 빈칸으로 옮겨요. */
  private async setLayout(mapId: MapId, list: Furniture[] | null, by?: string, changed?: string) {
    const layouts = await this.loadLayouts();
    const patch = list ? layoutPatchFromList(list, mapId) : null;
    if (patch) {
      layouts[mapId] = patch;
      await this.ctx.storage.put(layoutKey(mapId), patch);
    } else {
      delete layouts[mapId];
      await this.ctx.storage.delete(layoutKey(mapId));
    }
    delete this.mapDefs[mapId];
    const def = await this.mapDef(mapId);
    this.broadcast({ t: "layout", mapId, furniture: def.furniture, custom: !!patch, by, changed });
    for (const { ws, user } of this.joinedSockets()) {
      if ((user.mapId ?? "office") !== mapId || walkable(user.x, user.y, 1, def)) continue;
      const [sx, sy] = safeSpawn(def, [[user.x, user.y], def.portalSpawn]);
      const a = this.att(ws);
      if (!a.user) continue;
      a.user.x = sx;
      a.user.y = sy;
      a.user.moving = false;
      a.moveBudget = MOVE_BUDGET_CAP_PX;
      ws.serializeAttachment(a);
      this.broadcast({ t: "warped", id: a.user.id, mapId, x: sx, y: sy });
    }
  }

  /** 앉는 칸에 다른 사람이 이미 있으면 그 자리에는 못 앉아요. */
  private seatOccupied(mapId: MapId, def: MapDef, x: number, y: number, exceptId: string): boolean {
    if (!seatAt(x, y, def)) return false;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    for (const { user } of this.joinedSockets()) {
      if (user.id === exceptId || (user.mapId ?? "office") !== mapId) continue;
      if (Math.floor(user.x / TILE) === tx && Math.floor(user.y / TILE) === ty) return true;
    }
    return false;
  }

  /** 그 맵에 서 있는 사람들의 발이 닿은 타일 */
  private occupiedTiles(mapId: MapId): [number, number][] {
    const out: [number, number][] = [];
    for (const { user } of this.joinedSockets()) {
      if ((user.mapId ?? "office") !== mapId) continue;
      for (const [dx, dy] of [[-FOOT_HALF_W, -FOOT_HALF_H], [FOOT_HALF_W - 0.01, -FOOT_HALF_H], [-FOOT_HALF_W, FOOT_HALF_H - 0.01], [FOOT_HALF_W - 0.01, FOOT_HALF_H - 0.01]])
        out.push([Math.floor((user.x + dx) / TILE), Math.floor((user.y + dy) / TILE)]);
    }
    return out;
  }

  /** 편집 속도 제한(연결별 토큰 버킷) */
  private takeEditToken(a: Attachment, now: number): boolean {
    const t = Math.min(EDIT_RATE.capacity, (a.editTokens ?? EDIT_RATE.capacity) + (Math.max(0, now - (a.editAt ?? now)) / 1000) * EDIT_RATE.refillPerSec);
    a.editAt = now;
    if (t < 1) {
      a.editTokens = t;
      return false;
    }
    a.editTokens = t - 1;
    return true;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const a = this.att(ws);
    if (!a || a.closing) return;
    const now = Date.now();
    // 연결별 전체 메시지 속도 제한(토큰 버킷). 잘못된 메시지·join 반복·거절된 이동은 위반 점수로 따로 세요.
    const allowed = takeToken(a.rate, now);
    ws.serializeAttachment(a);
    if (!allowed) {
      this.strike(ws, a, STRIKE.overflow, now);
      return;
    }
    if (typeof raw !== "string" || raw.length > MAX_MSG_BYTES) {
      this.send(ws, { t: "error", code: "bad_message", message: "메시지가 너무 커요." });
      this.strike(ws, a, STRIKE.malformed, now);
      return;
    }
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      this.strike(ws, a, STRIKE.malformed, now);
      return;
    }
    if (!msg || typeof msg !== "object" || typeof (msg as { t?: unknown }).t !== "string") {
      this.strike(ws, a, STRIKE.malformed, now);
      return;
    }

    if (msg.t === "join") {
      if (a.joined) {
        this.strike(ws, a, STRIKE.repeatJoin, now); // join 반복
        return;
      }
      const name = validateName(msg.name);
      const avatar: AvatarConfig | null = parseAvatar(msg.avatar);
      if (!name.ok || !avatar) {
        this.send(ws, { t: "error", code: "bad_join", message: name.ok ? "미니미 설정이 올바르지 않아요." : name.error });
        this.closeSocket(ws, 4000, "bad_join");
        await this.reschedule(ws);
        return;
      }
      const sid = typeof msg.sid === "string" && SID_RE.test(msg.sid) ? msg.sid : undefined;
      let others = this.joinedSockets();
      // 방 안 중복 이름 금지(NFC 정규화 + 대소문자 무시)
      const key = nameKey(name.name);
      // 같은 탭(같은 sid)이 끊겼다 다시 붙은 거면, 서버가 아직 모르고 있는 옛 연결을 닫고 이어서 들어와요.
      const stale = sid ? others.filter((o) => nameKey(o.user.name) === key && this.att(o.ws).sid === sid) : [];
      for (const o of stale) this.closeSocket(o.ws, CLOSE_REPLACED, "replaced");
      if (stale.length) others = others.filter((o) => !stale.some((s) => s.ws === o.ws));
      if (others.some((o) => nameKey(o.user.name) === key)) {
        this.send(ws, { t: "error", code: "name_taken", message: `'${name.name}' 이름은 이 방에서 이미 쓰고 있어요. 다른 이름으로 들어와 주세요.` });
        this.closeSocket(ws, CLOSE_NAME_TAKEN, "name_taken");
        await this.reschedule(ws);
        return;
      }
      if (others.length >= ROOM_CAP) {
        this.send(ws, { t: "error", code: "full", message: `방이 가득 찼어요. (최대 ${ROOM_CAP}명)` });
        this.closeSocket(ws, 4001, "full");
        await this.reschedule(ws);
        return;
      }
      const officeDef = await this.mapDef("office");
      const [sx, sy] = safeSpawn(officeDef, [SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)], ...SPAWN_POINTS]);
      const user: UserState = {
        id: crypto.randomUUID().slice(0, 8),
        name: name.name,
        avatar,
        x: sx,
        y: sy,
        dir: "down",
        moving: false,
        status: "chat",
        mapId: "office",
      };
      a.joined = true;
      a.user = user;
      a.sid = sid;
      ws.serializeAttachment(a);
      await this.rememberMember(user.name, avatar, now);
      const board = await this.loadBoard();
      const notes = await this.loadNotes(user.name);
      const stored = await this.loadLayouts();
      const layouts: Partial<Record<MapId, Furniture[]>> = {};
      for (const m of MAP_IDS) if (stored[m] || (this.testRoom && m === "office")) layouts[m] = (await this.mapDef(m)).furniture;
      const present = [user, ...others.map((o) => o.user)];
      const online = new Map(present.map((u) => [nameKey(u.name), u.id]));
      const members = this.membersOf(await this.loadRoster());
      const dms = this.dmsFor(user.name, await this.loadDms(now), online);
      // 전체 채팅은 저장하지 않아요. 다시 접속하면 비어 있고, 지금 붙어 있는 사람만 새 말을 봐요.
      this.send(ws, { t: "welcome", you: user.id, users: present, chat: [], board, layouts, notes, members, dms });
      this.broadcast({ t: "joined", user }, ws);
      await this.reschedule(); // 이제 join 타임아웃 대상이 아니에요
      return;
    }

    if (!a.joined || !a.user) return;
    const user = a.user;

    switch (msg.t) {
      case "move": {
        // 메시지 빈도는 위의 토큰 버킷이 제한해요. 이동 메시지를 간격으로 "버리면" 클라이언트가 보낸 줄 아는 위치와
        // 서버가 아는 위치가 벌어져서 다음 이동이 거절되니, 버리지 않고 아래 거리 예산으로 속도만 지켜요.
        const { x, y, dir, moving } = msg;
        if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || !DIRS.includes(dir)) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        const nx = Math.round(Math.min(Math.max(x, 0), WORLD_W));
        const ny = Math.round(Math.min(Math.max(y, 0), WORLD_H));
        // 과속·순간이동 방지: 걸을 수 있는 거리는 시간에 비례해 차오르는 예산(상한 MOVE_BUDGET_CAP_PX)만큼만 쓸 수 있어요.
        // 벽·가구 통과 방지: 지난 위치 → 새 위치 선분을 발 상자가 쓸고 지나가도 막힌 타일이 없어야 해요.
        const mapId: MapId = user.mapId && isMapId(user.mapId) ? user.mapId : "office";
        const def = await this.mapDef(mapId);
        const dist = Math.hypot(nx - user.x, ny - user.y);
        const budget = Math.min(MOVE_BUDGET_CAP_PX, (a.moveBudget ?? MOVE_BUDGET_CAP_PX) + Math.max(0, now - (a.lastMoveAt || now)) * MOVE_BUDGET_REFILL_PX_PER_MS);
        // 한 메시지당 절대 상한(MOVE_MAX_STEP_PX) + 거리 예산 + 구간 전체 충돌 검사(발 상자 크기, 모서리 끼임 방지)
        if (
          dist > MOVE_MAX_STEP_PX ||
          dist > budget ||
          !walkable(nx, ny, 1, def) ||
          !segmentWalkable(user.x, user.y, nx, ny, 0, SERVER_FOOT_TOLERANCE, def)
        ) {
          a.moveBudget = budget;
          a.lastMoveAt = now;
          this.send(ws, { t: "correct", x: user.x, y: user.y });
          this.strike(ws, a, STRIKE.rejectedMove, now); // 거절된 이동 반복도 세요(attachment 저장 포함)
          return;
        }
        if (this.seatOccupied(mapId, def, nx, ny, user.id)) {
          a.moveBudget = budget;
          a.lastMoveAt = now;
          this.send(ws, { t: "correct", x: user.x, y: user.y });
          this.send(ws, { t: "error", code: "bad_message", message: "그 자리는 이미 누가 앉아 있어요." });
          return;
        }
        a.moveBudget = budget - dist;
        user.x = nx;
        user.y = ny;
        user.dir = dir;
        user.moving = !!moving;
        a.lastMoveAt = now;
        ws.serializeAttachment(a);
        this.broadcast({ t: "moved", id: user.id, x: nx, y: ny, dir, moving: !!moving }, ws);
        return;
      }
      case "chat": {
        const text = cleanChat(msg.text);
        if (!text) {
          if (typeof msg.text !== "string") this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        a.chatTimes = a.chatTimes.filter((t) => now - t < CHAT_RATE.windowMs);
        if (a.chatTimes.length >= CHAT_RATE.count) {
          this.send(ws, { t: "error", code: "rate_limited", message: "조금 천천히 말해 주세요." });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.chatTimes.push(now);
        ws.serializeAttachment(a);
        const m: ChatMessage = { id: crypto.randomUUID().slice(0, 12), userId: user.id, name: user.name, text, ts: now };
        this.broadcast({ t: "chat", msg: m });
        return;
      }
      case "dm": {
        if (typeof msg.text !== "string" || (msg.toId != null && typeof msg.toId !== "string") || (msg.toName != null && typeof msg.toName !== "string")) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        const text = cleanChat(msg.text);
        if (!text) {
          this.send(ws, { t: "error", code: "bad_message", message: "메시지를 입력해 주세요." });
          return;
        }
        let targetName: string | null = null;
        let targetWs: WebSocket | null = null;
        if (typeof msg.toId === "string" && msg.toId) {
          targetWs = this.socketByUserId(msg.toId);
          targetName = targetWs ? (this.att(targetWs).user?.name ?? null) : null;
        }
        if (!targetName && typeof msg.toName === "string") {
          const want = nameKey(msg.toName);
          const found = (await this.loadRoster()).find((m) => nameKey(m.name) === want);
          if (found) {
            targetName = found.name;
            targetWs = this.joinedSockets().find((o) => nameKey(o.user.name) === want)?.ws ?? null;
          }
        }
        if (!targetName || nameKey(targetName) === nameKey(user.name)) {
          this.send(ws, { t: "error", code: "bad_message", message: targetName ? "자기 자신에게는 보낼 수 없어요." : "상대를 찾을 수 없어요." });
          return;
        }
        // 전체 채팅과 같은 속도 제한(연결별). 대화는 90일 동안 저장해서 다시 접속해도 보여요.
        a.chatTimes = a.chatTimes.filter((t) => now - t < DM_RATE.windowMs);
        if (a.chatTimes.length >= DM_RATE.count) {
          this.send(ws, { t: "error", code: "rate_limited", message: "조금 천천히 말해 주세요." });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.chatTimes.push(now);
        ws.serializeAttachment(a);
        const stored: StoredDm = {
          id: crypto.randomUUID().slice(0, 12),
          fromName: user.name,
          toName: targetName,
          text,
          ts: now,
        };
        const all = await this.loadDms(now);
        all.push(stored);
        this.dms = all.filter((d) => d.ts >= now - DM_KEEP_MS).slice(-DM_MAX);
        await this.ctx.storage.put(DMS_KEY, this.dms);
        if (targetWs) {
          const targetId = this.att(targetWs).user?.id ?? "";
          const dm: DmMessage = { ...stored, fromId: user.id, toId: targetId };
          this.send(targetWs, { t: "dm", msg: dm });
        }
        return;
      }
      case "board_post": {
        if (typeof msg.text !== "string") {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        // 보이지 않는 문자·제어문자 제거, NFC, 줄/글자 수 제한(서버가 다시 정리). 비면 거부.
        const text = cleanPost(msg.text);
        if (!text) {
          this.send(ws, { t: "error", code: "bad_message", message: "게시판에 올릴 내용을 입력해 주세요." });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        // 작성 속도 제한: 연달아 쓰는 최소 간격 + 1분에 최대 개수. 넘으면 거부하고 벌점(반복하면 연결이 끊겨요).
        const times = (a.postTimes ?? []).filter((t) => now - t < BOARD_RATE.windowMs);
        if (times.length && now - times[times.length - 1] < BOARD_RATE.minGapMs) {
          this.send(ws, { t: "error", code: "rate_limited", message: "게시글은 조금 천천히 올려 주세요." });
          this.strike(ws, a, STRIKE.boardSpam, now);
          return;
        }
        if (times.length >= BOARD_RATE.count) {
          this.send(ws, { t: "error", code: "rate_limited", message: `게시글은 1분에 ${BOARD_RATE.count}개까지 올릴 수 있어요.` });
          this.strike(ws, a, STRIKE.boardSpam, now);
          return;
        }
        times.push(now);
        a.postTimes = times;
        ws.serializeAttachment(a);
        // 작성자 이름·id·시각은 서버가 정해요.
        const post: BoardPost = { id: crypto.randomUUID().slice(0, 12), userId: user.id, name: user.name, text, ts: now };
        const board = await this.loadBoard();
        board.push(post);
        if (board.length > BOARD_MAX_POSTS) board.splice(0, board.length - BOARD_MAX_POSTS); // 오래된 글부터 정리
        await this.saveBoard(board);
        this.broadcast({ t: "board_post", post });
        return;
      }
      case "board_delete": {
        if (typeof msg.id !== "string" || !msg.id || msg.id.length > 32) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        const board = await this.loadBoard();
        const post = board.find((p) => p.id === msg.id);
        if (!post) return;
        if (nameKey(post.name) !== nameKey(user.name)) {
          this.send(ws, { t: "error", code: "bad_message", message: "내가 쓴 글만 지울 수 있어요." });
          return;
        }
        await this.saveBoard(board.filter((p) => p.id !== msg.id));
        this.broadcast({ t: "board_delete", id: msg.id });
        return;
      }
      case "notes": {
        const notes = readNotes(msg);
        if (!notes) {
          this.send(ws, { t: "error", code: "bad_message", message: "저장할 글 형식이 올바르지 않아요." });
          return;
        }
        await this.ctx.storage.put(notesKey(user.name), notes);
        return;
      }
      case "status": {
        if (!STATUSES.includes(msg.status)) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (msg.status === user.status) return;
        // status는 500ms에 한 번만. 너무 잦으면 버리고 지금 상태를 다시 알려 줘요.
        if (now - a.lastStatusAt < STATUS_MIN_INTERVAL_MS) {
          this.send(ws, { t: "status", id: user.id, status: user.status });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastStatusAt = now;
        user.status = msg.status;
        ws.serializeAttachment(a);
        this.broadcast({ t: "status", id: user.id, status: user.status });
        return;
      }
      case "timer": {
        if (!(msg.phase === "off" || (TIMER_PHASES as readonly string[]).includes(msg.phase))) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        let next: Attachment["timer"];
        if (msg.phase !== "off") {
          const ms = msg.ms;
          // 값 범위: 1초 이상, 단계별 최댓값(집중 90분 / 휴식 30분) 이하의 유한한 수
          if (typeof ms !== "number" || !Number.isFinite(ms) || ms < POMO_MIN_MS || ms > POMO_MAX_MS[msg.phase]) {
            this.strike(ws, a, STRIKE.malformed, now);
            return;
          }
          next = { phase: msg.phase, endsAt: now + Math.round(ms) };
        }
        // timer는 500ms에 한 번만. 너무 잦으면 버리고 지금 타이머를 다시 알려 줘요.
        if (now - (a.lastTimerAt ?? 0) < TIMER_MIN_INTERVAL_MS) {
          this.send(ws, { t: "timer", id: user.id, timer: this.timerOf(a, now) ?? null });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastTimerAt = now;
        a.timer = next;
        ws.serializeAttachment(a);
        this.broadcast({ t: "timer", id: user.id, timer: this.timerOf(a, now) ?? null });
        return;
      }
      case "emote": {
        if (!EMOTES.includes(msg.emote)) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (now - a.lastEmoteAt < 400) {
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastEmoteAt = now;
        ws.serializeAttachment(a);
        // 분노는 이모지와 두 검열 문구를 같은 확률로 골라 모두에게 보여 줘요.
        // 이전 클라이언트의 swear 요청도 통합하고, 따라가기는 원래 결과를 복사해요.
        let emote = msg.emote;
        let mark: 0 | 1 | undefined;
        if (!msg.mirror && (emote === "anger" || emote === "swear")) {
          const choice = Math.floor(Math.random() * 3);
          emote = choice === 0 ? "anger" : "swear";
          mark = choice === 0 ? undefined : choice === 1 ? 0 : 1;
        } else if (emote === "swear") {
          mark = msg.mark === 0 || msg.mark === 1 ? msg.mark : Math.random() < 0.5 ? 0 : 1;
        }
        this.broadcast({ t: "emote", id: user.id, emote, ...(msg.mirror ? { mirror: true } : {}), ...(mark === undefined ? {} : { mark }) });
        return;
      }
      case "hold": {
        const item = msg.item === null ? null : msg.item === "americano" || msg.item === "iced" ? "americano" : undefined;
        if (item === undefined) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (now - (a.lastHoldAt ?? 0) < 200) {
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastHoldAt = now;
        user.held = item;
        ws.serializeAttachment(a);
        this.broadcast({ t: "hold", id: user.id, item });
        return;
      }
      case "ride": {
        const ride = msg.ride === null ? null : isRideId(msg.ride) ? msg.ride : undefined;
        if (ride === undefined) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (now - (a.lastRideAt ?? 0) < 200) {
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastRideAt = now;
        user.ride = ride;
        ws.serializeAttachment(a);
        this.broadcast({ t: "ride", id: user.id, ride });
        return;
      }
      case "warp": {
        if (msg.mapId === "plaza" || user.mapId !== "plaza") return;
        if (!isMapId(msg.mapId)) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (now - (a.lastWarpAt ?? 0) < 800) {
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        const dest = await this.mapDef(msg.mapId);
        const [sx, sy] = safeSpawn(dest, [dest.portalSpawn]);
        a.lastWarpAt = now;
        user.mapId = msg.mapId;
        user.x = sx;
        user.y = sy;
        user.moving = false;
        user.dir = "up";
        a.moveBudget = MOVE_BUDGET_CAP_PX;
        a.lastMoveAt = now;
        ws.serializeAttachment(a);
        this.broadcast({ t: "warped", id: user.id, mapId: msg.mapId, x: sx, y: sy });
        return;
      }
      case "duty":
      case "order":
        // 이전 클라이언트의 유료 주문과 수당 지급도 중단해요.
        this.send(ws, { t: "error", code: "order_rejected", message: "이제 커피는 무료예요. 새로고침해 주세요." });
        return;
      case "furn": {
        if (LAYOUT_LOCKED) {
          this.send(ws, { t: "error", code: "edit_rejected", message: "배치가 확정되어 가구를 바꿀 수 없어요." });
          return;
        }
        // 잠금이 풀리면 누구나 편집할 수 있어요. 서버가 종류·범위·방향·크기·겹침·개수와 속도를 검사해요.
        if (!isMapId(msg.mapId) || !msg.edit || typeof msg.edit !== "object") {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if ((user.mapId ?? "office") !== msg.mapId) {
          this.send(ws, { t: "error", code: "edit_rejected", message: "지금 있는 맵의 가구만 편집할 수 있어요." });
          return;
        }
        if (!this.takeEditToken(a, now)) {
          ws.serializeAttachment(a);
          this.send(ws, { t: "error", code: "rate_limited", message: "조금 천천히 편집해 주세요." });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        ws.serializeAttachment(a);
        const def = await this.mapDef(msg.mapId);
        const res = applyFurnitureEdit(def.furniture, msg.edit, msg.mapId, { occupied: this.occupiedTiles(msg.mapId), newId: () => "e" + crypto.randomUUID().slice(0, 8) });
        if (!res.ok) {
          this.send(ws, { t: "error", code: "edit_rejected", message: res.error });
          return;
        }
        await this.setLayout(msg.mapId, res.list, user.id, res.id);
        return;
      }
      case "furn_reset": {
        if (LAYOUT_LOCKED) {
          this.send(ws, { t: "error", code: "edit_rejected", message: "배치가 확정되어 처음 배치로 되돌릴 수 없어요." });
          return;
        }
        if (!isMapId(msg.mapId)) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        if (now - (a.lastResetAt ?? 0) < EDIT_RATE.resetGapMs) {
          this.send(ws, { t: "error", code: "rate_limited", message: "조금 뒤에 다시 되돌려 주세요." });
          this.strike(ws, a, STRIKE.throttled, now);
          return;
        }
        a.lastResetAt = now;
        ws.serializeAttachment(a);
        await this.setLayout(msg.mapId, null, user.id);
        return;
      }
      case "kick":
      case "member_delete": {
        if (typeof msg.name !== "string" || !msg.name || msg.name.length > 40) {
          this.strike(ws, a, STRIKE.malformed, now);
          return;
        }
        const want = nameKey(msg.name);
        if (want === nameKey(user.name)) {
          this.send(ws, { t: "error", code: "admin_rejected", message: "자기 자신은 강퇴하거나 삭제할 수 없어요." });
          return;
        }
        const targets = this.joinedSockets().filter((o) => nameKey(o.user.name) === want);
        if (msg.t === "member_delete") {
          const roster = await this.loadRoster();
          const next = roster.filter((m) => nameKey(m.name) !== want);
          if (next.length === roster.length && targets.length === 0) {
            this.send(ws, { t: "error", code: "admin_rejected", message: "그 멤버를 찾을 수 없어요." });
            return;
          }
          // 명단에서 이 사람 한 줄만 빼고 다시 적어요. 다른 저장 값은 건드리지 않아요.
          this.roster = next;
          await this.ctx.storage.put(ROSTER_KEY, next);
          this.broadcast({ t: "members", members: this.membersOf(next) });
        } else if (targets.length === 0) {
          this.send(ws, { t: "error", code: "admin_rejected", message: "그 사람은 지금 접속해 있지 않아요." });
          return;
        }
        for (const o of targets) {
          this.send(o.ws, { t: "error", code: "admin_rejected", message: msg.t === "kick" ? "관리자에 의해 강퇴되었어요." : "관리자에 의해 멤버에서 삭제되었어요." });
          this.closeSocket(o.ws, CLOSE_KICKED, msg.t === "kick" ? "kicked" : "deleted");
        }
        return;
      }
      case "leave": {
        this.closeSocket(ws, 1000, "bye"); // 이후 메시지는 무시돼서 leave/join 반복이 안 돼요
        await this.reschedule(ws);
        return;
      }
      default:
        this.strike(ws, a, STRIKE.malformed, now); // 모르는 메시지 종류
    }
  }

  private handleGone(ws: WebSocket) {
    const a = this.att(ws);
    if (a?.joined && a.user) {
      const id = a.user.id;
      a.joined = false;
      a.closing = true;
      ws.serializeAttachment(a);
      this.broadcast({ t: "left", id }, ws);
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.handleGone(ws);
    await this.reschedule(ws);
    try {
      ws.close(code >= 3000 && code < 5000 ? code : 1000, "closing");
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws: WebSocket) {
    this.handleGone(ws);
    await this.reschedule(ws);
  }
}
