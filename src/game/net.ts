// 오피스 방 WebSocket 연결. 끊기면 자동으로 다시 붙고, 다시 입장(join)해요.
import type { ClientMsg, ServerMsg } from "../shared/protocol";

export class OfficeConnection {
  private ws: WebSocket | null = null;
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
  ) {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    this.url = `${proto}//${location.host}/ws?room=${encodeURIComponent(room)}`;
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
      this.onState("open");
      ws.send(JSON.stringify(this.join()));
    };
    ws.onmessage = (ev) => {
      try {
        this.onMsg(JSON.parse(ev.data as string) as ServerMsg);
      } catch {
        /* 잘못된 메시지는 무시 */
      }
    };
    ws.onclose = (ev) => {
      this.ws = null;
      this.onState("closed");
      // 방이 가득 찼거나(4001) 입장 정보가 잘못됐거나(4000) 이름이 겹치면(4003) 다시 붙지 않아요.
      if (this.closedByUser || ev.code === 4000 || ev.code === 4001 || ev.code === 4003) return;
      const wait = Math.min(1000 * 2 ** this.retry++, 10000);
      this.timer = window.setTimeout(() => this.connect(), wait);
    };
  }

  send(msg: ClientMsg) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closedByUser = true;
    window.clearTimeout(this.timer);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "leave" } satisfies ClientMsg));
    this.ws?.close(1000);
  }
}
