import { DurableObject } from "cloudflare:workers";
import { parseAvatar, validateName, type AvatarConfig } from "../src/shared/avatar";
import { SPAWN_POINTS, WORLD_H, WORLD_W, segmentWalkable, walkable } from "../src/shared/map";
import {
  CHAT_HISTORY,
  CHAT_RATE,
  DIRS,
  EMOTES,
  MOVE_MIN_INTERVAL_MS,
  ROOM_CAP,
  STATUSES,
  cleanChat,
  maxMoveDistance,
  type ChatMessage,
  type ClientMsg,
  type ServerMsg,
  type UserState,
} from "../src/shared/protocol";

/** 소켓마다 붙여 두는 상태. 하이버네이션에서 깨어나도 남아 있어요(2KB 이하). */
interface Attachment {
  joined: boolean;
  user?: UserState;
  lastMoveAt: number;
  chatTimes: number[];
  lastEmoteAt: number;
}

const MAX_MSG_BYTES = 4096;

export class OfficeRoom extends DurableObject {
  private chat: ChatMessage[] | null = null;

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // 하이버네이션 API: 메시지가 없을 땐 DO가 메모리에서 내려가도 연결이 유지돼요.
    this.ctx.acceptWebSocket(server);
    const att: Attachment = { joined: false, lastMoveAt: 0, chatTimes: [], lastEmoteAt: 0 };
    server.serializeAttachment(att);
    return new Response(null, { status: 101, webSocket: client });
  }

  private att(ws: WebSocket): Attachment {
    return ws.deserializeAttachment() as Attachment;
  }

  private joinedSockets(): { ws: WebSocket; user: UserState }[] {
    const out: { ws: WebSocket; user: UserState }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      const a = this.att(ws);
      if (a?.joined && a.user) out.push({ ws, user: a.user });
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

  private async loadChat(): Promise<ChatMessage[]> {
    if (!this.chat) this.chat = (await this.ctx.storage.get<ChatMessage[]>("chat")) ?? [];
    return this.chat;
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string" || raw.length > MAX_MSG_BYTES) {
      this.send(ws, { t: "error", code: "bad_message", message: "메시지가 너무 커요." });
      return;
    }
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || typeof (msg as { t?: unknown }).t !== "string") return;
    const a = this.att(ws);
    const now = Date.now();

    if (msg.t === "join") {
      if (a.joined) return;
      const name = validateName(msg.name);
      const avatar: AvatarConfig | null = parseAvatar(msg.avatar);
      if (!name.ok || !avatar) {
        this.send(ws, { t: "error", code: "bad_join", message: name.ok ? "미니미 설정이 올바르지 않아요." : name.error });
        ws.close(4000, "bad_join");
        return;
      }
      const others = this.joinedSockets();
      if (others.length >= ROOM_CAP) {
        this.send(ws, { t: "error", code: "full", message: `방이 가득 찼어요. (최대 ${ROOM_CAP}명)` });
        ws.close(4001, "full");
        return;
      }
      const [sx, sy] = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
      const user: UserState = {
        id: crypto.randomUUID().slice(0, 8),
        name: name.name,
        avatar,
        x: sx,
        y: sy,
        dir: "down",
        moving: false,
        status: "chat",
      };
      a.joined = true;
      a.user = user;
      ws.serializeAttachment(a);
      const chat = await this.loadChat();
      this.send(ws, { t: "welcome", you: user.id, users: [user, ...others.map((o) => o.user)], chat: chat.slice(-50) });
      this.broadcast({ t: "joined", user }, ws);
      return;
    }

    if (!a.joined || !a.user) return;
    const user = a.user;

    switch (msg.t) {
      case "move": {
        // 서버 쪽 스로틀: 너무 잦은 이동은 버려요(클라이언트는 ~10/s로 보냄).
        if (now - a.lastMoveAt < MOVE_MIN_INTERVAL_MS) return;
        const { x, y, dir, moving } = msg;
        if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return;
        if (!DIRS.includes(dir)) return;
        const nx = Math.round(Math.min(Math.max(x, 0), WORLD_W));
        const ny = Math.round(Math.min(Math.max(y, 0), WORLD_H));
        // 과속·순간이동 방지: 지난 이동 이후 시간만큼만 갈 수 있어요(MOVE_SPEED 기준 + 여유).
        // 벽·가구 통과 방지: 지난 위치 → 새 위치 선분을 발 상자가 쓸고 지나가도 막힌 타일이 없어야 해요.
        const dist = Math.hypot(nx - user.x, ny - user.y);
        if (dist > maxMoveDistance(now - a.lastMoveAt) || !walkable(nx, ny, 1) || !segmentWalkable(user.x, user.y, nx, ny, 2)) {
          a.lastMoveAt = now;
          ws.serializeAttachment(a);
          this.send(ws, { t: "correct", x: user.x, y: user.y });
          return;
        }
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
        if (!text) return;
        a.chatTimes = a.chatTimes.filter((t) => now - t < CHAT_RATE.windowMs);
        if (a.chatTimes.length >= CHAT_RATE.count) {
          this.send(ws, { t: "error", code: "rate_limited", message: "조금 천천히 말해 주세요." });
          ws.serializeAttachment(a);
          return;
        }
        a.chatTimes.push(now);
        ws.serializeAttachment(a);
        const m: ChatMessage = { id: crypto.randomUUID().slice(0, 12), userId: user.id, name: user.name, text, ts: now };
        const chat = await this.loadChat();
        chat.push(m);
        if (chat.length > CHAT_HISTORY) chat.splice(0, chat.length - CHAT_HISTORY);
        await this.ctx.storage.put("chat", chat);
        this.broadcast({ t: "chat", msg: m });
        return;
      }
      case "status": {
        if (!STATUSES.includes(msg.status) || msg.status === user.status) return;
        user.status = msg.status;
        ws.serializeAttachment(a);
        this.broadcast({ t: "status", id: user.id, status: user.status });
        return;
      }
      case "emote": {
        if (!EMOTES.includes(msg.emote) || now - a.lastEmoteAt < 400) return;
        a.lastEmoteAt = now;
        ws.serializeAttachment(a);
        this.broadcast({ t: "emote", id: user.id, emote: msg.emote });
        return;
      }
      case "leave": {
        ws.close(1000, "bye");
        this.handleGone(ws);
        return;
      }
    }
  }

  private handleGone(ws: WebSocket) {
    const a = this.att(ws);
    if (a?.joined && a.user) {
      const id = a.user.id;
      a.joined = false;
      ws.serializeAttachment(a);
      this.broadcast({ t: "left", id }, ws);
    }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    this.handleGone(ws);
    try {
      ws.close(code >= 3000 && code < 5000 ? code : 1000, "closing");
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws: WebSocket) {
    this.handleGone(ws);
  }
}
