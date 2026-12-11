import { OfficeRoom } from "./room";

export { OfficeRoom };

export interface Env {
  OFFICE_ROOM: DurableObjectNamespace<OfficeRoom>;
  ASSETS: Fetcher;
}

const ROOM_RE = /^[a-z0-9-]{1,32}$/;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("WebSocket 연결만 받아요.", { status: 426 });
      }
      const room = url.searchParams.get("room") ?? "main";
      if (!ROOM_RE.test(room)) return new Response("잘못된 방 이름이에요.", { status: 400 });
      // 오피스 방 하나 = Durable Object 하나
      const stub = env.OFFICE_ROOM.get(env.OFFICE_ROOM.idFromName(room));
      return stub.fetch(request);
    }

    if (url.pathname === "/api/health") {
      return Response.json({ ok: true });
    }

    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
