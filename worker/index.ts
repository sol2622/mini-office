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

    if (url.pathname === "/ws" || url.pathname === "/test/ws") {
      // 다른 사이트(또는 Origin 없는 클라이언트)가 사용자 브라우저를 통해 방에 붙는 걸 막아요.
      if (!isAllowedOrigin(request.headers.get("Origin"))) {
        return new Response("허용되지 않은 Origin이에요.", { status: 403 });
      }
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return new Response("WebSocket 연결만 받아요.", { status: 426 });
      }
      const room = url.pathname === "/test/ws" ? "asset-test" : url.searchParams.get("room") ?? "main";
      if (!isValidRoomName(room)) return new Response("잘못된 방 이름이에요.", { status: 400 });
      // 오피스 방 하나 = Durable Object 하나
      const stub = env.OFFICE_ROOM.get(env.OFFICE_ROOM.idFromName(room));
      return stub.fetch(request);
    }

    if (url.pathname === "/api/health") {
      const l = limitsFromEnv(env);
      return Response.json({ ok: true, limits: { joinTimeoutMs: l.joinTimeoutMs, emptyRoomTtlMs: l.emptyRoomTtlMs, connectionCap: l.connectionCap, boardTtlMs: l.boardTtlMs } });
    }

    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

/** 허용 Origin: 운영 도메인, 개발용 localhost / 127.0.0.1(아무 포트, http만) */
const PROD_ORIGIN = "https://office.hubcloud.cloud";
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (origin === PROD_ORIGIN) return true;
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin);
}
