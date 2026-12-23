// 오피스 방 WebSocket 연결. 끊기면 자동으로 다시 붙고, 다시 입장(join)해요.
import type { ClientMsg, ServerMsg } from "../shared/protocol";

export interface Heartbeat {
  /** ping을 보내는 간격 */
  pingMs: number;
  /** ping을 보낸 뒤 이 시간 안에 아무 응답(pong 포함 어떤 메시지든)도 없으면 끊긴 걸로 보고 다시 붙어요 */
  pongTimeoutMs: number;
}
export const DEFAULT_HEARTBEAT: Heartbeat = { pingMs: 25_000, pongTimeoutMs: 10_000 };

export class OfficeConnection {
  private ws: WebSocket | null = null;
  /** 이 페이지(연결 객체)마다 한 번 만드는 임의 값. 끊겼다 다시 붙을 때 서버의 옛 연결을 대신하는 데 써요. */
  private sid = crypto.randomUUID();
  private hbTimer: number | undefined;
  /** 아직 답을 못 받은 ping을 보낸 시각(없으면 0) */
  private pingPendingAt = 0;
  private lastRxAt = 0;
  private hb: Heartbeat;
  /** 테스트용 통계 */
  readonly stats = { pings: 0, pongs: 0, deadReconnects: 0, opens: 0 };
  private closedByUser = false;
  private retry = 0;
  private timer: number | undefined;
  private url: string;
  private join: () => ClientMsg;
  private onMsg: (m: ServerMsg) => void;
  private onState: (s: "connecting" | "open" | "closed") => void;

  constructor(
    room: string,
    join: () => ClientMsg,
    onMsg: (m: ServerMsg) => void,
    onState: (s: "connecting" | "open" | "closed") => void,
    heartbeat: Heartbeat = DEFAULT_HEARTBEAT,
  ) {
    this.hb = heartbeat;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    this.url = `${proto}//${location.host}${location.pathname.startsWith("/test") ? "/test/ws" : "/ws"}?room=${encodeURIComponent(room)}`;
    this.join = join;
    this.onMsg = onMsg;
    this.onState = onState;
  }

  connect() {
    this.onState("connecting");
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.stats.opens++;
      this.onState("open");
      ws.send(JSON.stringify({ ...this.join(), sid: this.sid }));
      this.startHeartbeat(ws);
    };
    ws.onmessage = (ev) => {
      this.lastRxAt = Date.now();
      this.pingPendingAt = 0; // 어떤 메시지든 받았으면 연결이 살아 있어요
      // 하트비트 응답은 JSON이 아니에요(서버 런타임이 자동으로 보내요).
      if (ev.data === "pong") {
        this.stats.pongs++;
        return;
      }
      try {
        this.onMsg(JSON.parse(ev.data as string) as ServerMsg);
      } catch {
        /* 잘못된 메시지는 무시 */
      }
    };
    ws.onclose = (ev) => {
      this.stopHeartbeat();
      this.ws = null;
      this.onState("closed");
      // 방이 가득 찼거나(4001) 입장 정보가 잘못됐거나(4000) 이름이 겹치거나(4003) 다른 연결이 대신했으면(4004) 다시 붙지 않아요.
      if (this.closedByUser || ev.code === 4000 || ev.code === 4001 || ev.code === 4003 || ev.code === 4004 || ev.code === 4005) return;
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    const wait = Math.min(1000 * 2 ** this.retry++, 10000);
    this.timer = window.setTimeout(() => this.connect(), wait);
  }

  /** 주기적으로 "ping"을 보내고, 보낸 뒤 제한 시간 안에 아무 소식도 없으면 죽은 연결로 보고 새로 붙어요. */
  private startHeartbeat(ws: WebSocket) {
    this.stopHeartbeat();
    this.lastRxAt = Date.now();
    this.pingPendingAt = 0;
    const tick = Math.max(50, Math.min(1000, this.hb.pingMs / 2, this.hb.pongTimeoutMs / 2));
    this.hbTimer = window.setInterval(() => {
      if (ws !== this.ws || ws.readyState !== WebSocket.OPEN) return;
      const now = Date.now();
      if (this.pingPendingAt && now - this.pingPendingAt > this.hb.pongTimeoutMs) {
        // 닫힘 이벤트는 죽은 연결에선 한참 뒤에 오니 기다리지 않고 바로 정리하고 다시 붙어요.
        this.stats.deadReconnects++;
        ws.onclose = null;
        ws.onmessage = null;
        this.stopHeartbeat();
        this.ws = null;
        try {
          ws.close();
        } catch {
          /* 이미 닫힘 */
        }
        this.onState("closed");
        this.scheduleReconnect();
        return;
      }
      // 답을 기다리는 ping이 없고 pingMs 동안 조용했으면 ping을 보내요(그동안 다른 메시지가 오갔다면 이미 살아 있는 거예요).
      if (!this.pingPendingAt && now - this.lastRxAt >= this.hb.pingMs) {
        this.pingPendingAt = now;
        this.stats.pings++;
        ws.send("ping");
      }
    }, tick);
  }

  private stopHeartbeat() {
    window.clearInterval(this.hbTimer);
    this.hbTimer = undefined;
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closedByUser = true;
    window.clearTimeout(this.timer);
    this.stopHeartbeat();
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "leave" } satisfies ClientMsg));
    this.ws?.close(1000);
  }
}
