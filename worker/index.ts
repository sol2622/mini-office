import { isValidRoomName } from "../src/shared/protocol";
import { limitsFromEnv, type LimitEnv } from "./limits";
import { OfficeRoom } from "./room";

export { OfficeRoom };

export interface Env extends LimitEnv {
  OFFICE_ROOM: DurableObjectNamespace<OfficeRoom>;
  ASSETS: Fetcher;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("WebSocket 연결만 받아요.", { status: 426 });
      }
      const room = url.searchParams.get("room") ?? "main";
      if (!isValidRoomName(room)) return new Response("잘못된 방 이름이에요.", { status: 400 });
      // 오피스 방 하나 = Durable Object 하나
      const stub = env.OFFICE_ROOM.get(env.OFFICE_ROOM.idFromName(room));
      return stub.fetch(request);
    }

    if (url.pathname === "/api/health") {
      const l = limitsFromEnv(env);
      return Response.json({ ok: true, limits: { joinTimeoutMs: l.joinTimeoutMs, emptyRoomTtlMs: l.emptyRoomTtlMs, connectionCap: l.connectionCap } });
    }

    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
