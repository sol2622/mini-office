import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";

const mobile = "(max-width: 820px), (max-height: 520px)";

type Geometry = { x: number; y: number; width: number; height: number };
const edge = 8;
const minWidth = 320;
const minHeight = 300;
function fitGeometry(value: Geometry): Geometry {
  const width = Math.min(Math.max(minWidth, value.width), Math.min(900, window.innerWidth - edge * 2));
  const height = Math.min(Math.max(minHeight, value.height), window.innerHeight - edge * 2);
  return {
    x: Math.min(Math.max(edge, value.x), window.innerWidth - width - edge),
    y: Math.min(Math.max(edge, value.y), window.innerHeight - height - edge),
    width, height,
  };
}
function initialGeometry(): Geometry {
  const width = Math.min(560, window.innerWidth - edge * 2);
  const height = Math.min(680, window.innerHeight - edge * 2);
  return fitGeometry({
    x: (window.innerWidth - width) / 2,
    y: (window.innerHeight - height) / 2,
    width, height,
  });
}

export function useChatPanel(open: boolean, thread: boolean, close: () => void, leaveThread: () => void) {
  const drawer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [geometry, setGeometry] = useState(initialGeometry);
  const [compact, setCompact] = useState(() => matchMedia(mobile).matches);
  const moving = useRef<{ id: number; x: number; y: number; start: Geometry } | null>(null);
  const sizing = useRef<{ id: number; x: number; y: number; start: Geometry } | null>(null);
  const current = useRef({ thread, close, leaveThread });
  current.current = { thread, close, leaveThread };
  const back = () => thread ? leaveThread() : close();

  useLayoutEffect(() => {
    const media = matchMedia(mobile);
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    const onResize = () => setGeometry((previous) => fitGeometry(previous));
    window.addEventListener("resize", onResize);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    if (!compact) setGeometry((previous) => fitGeometry(previous));
    const panel = drawer.current!;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      if (compact && current.current.thread) current.current.leaveThread();
      else current.current.close();
    };
    window.addEventListener("keydown", key, true);
    const focus = panel.querySelector<HTMLButtonElement>(compact ? ".chat-back" : ".chat-close");
    focus?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const fit = () => {
      if (!compact || !viewport) return;
      panel.style.setProperty("--chat-height", viewport.height + "px");
      panel.style.setProperty("--chat-top", viewport.offsetTop + "px");
    };
    // DM에서 기기 뒤로가기는 친구 목록까지만 이동해요.
    const push = () => history.pushState({ ...history.state, moyeoChat: true }, "");
    const pop = () => {
      if (current.current.thread) {
        current.current.leaveThread();
        push();
      } else current.current.close();
    };
    const siblings = Array.from(panel.parentElement!.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el !== panel && !el.inert
    );
    if (compact) {
      siblings.forEach(el => { el.inert = true; });
      fit();
      viewport?.addEventListener("resize", fit);
      viewport?.addEventListener("scroll", fit);
      if (!history.state?.moyeoChat) push();
      window.addEventListener("popstate", pop);
    }
    return () => {
      window.removeEventListener("keydown", key, true);
      moving.current = null;
      sizing.current = null;
      if (compact) {
        siblings.forEach(el => { el.inert = false; });
        window.removeEventListener("popstate", pop);
        viewport?.removeEventListener("resize", fit);
        viewport?.removeEventListener("scroll", fit);
        if (history.state?.moyeoChat) history.back();
      }
      const trigger = opener.current;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, compact]);

  const startMove = (e: PointerEvent<HTMLDivElement>) => {
    if (compact || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    moving.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: geometry };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const start = moving.current;
    if (!start || start.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setGeometry(fitGeometry({ ...start.start, x: start.start.x + e.clientX - start.x, y: start.start.y + e.clientY - start.y }));
  };
  const finishMove = (e: PointerEvent<HTMLDivElement>) => {
    if (moving.current?.id !== e.pointerId) return;
    moving.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    if (compact || e.button !== 0) return;
    sizing.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: geometry };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  };
  const resize = (e: PointerEvent<HTMLDivElement>) => {
    const start = sizing.current;
    if (!start || start.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    setGeometry(fitGeometry({
      ...start.start,
      width: Math.min(window.innerWidth - start.start.x - edge, start.start.width + e.clientX - start.x),
      height: Math.min(window.innerHeight - start.start.y - edge, start.start.height + e.clientY - start.y),
    }));
  };
  const finishResize = (e: PointerEvent<HTMLDivElement>) => {
    if (sizing.current?.id !== e.pointerId) return;
    sizing.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    setGeometry((previous) => fitGeometry({
      ...previous,
      width: Math.min(window.innerWidth - previous.x - edge, previous.width + (e.key === "ArrowRight" ? 24 : e.key === "ArrowLeft" ? -24 : 0)),
      height: Math.min(window.innerHeight - previous.y - edge, previous.height + (e.key === "ArrowDown" ? 24 : e.key === "ArrowUp" ? -24 : 0)),
    }));
  };
  return {
    drawer, opener, compact, geometry, back, startMove, move, finishMove,
    startResize, resize, finishResize, arrows,
    limit: () => Math.min(900, window.innerWidth - geometry.x - edge),
    popupStyle: { left: geometry.x, top: geometry.y, width: geometry.width, height: geometry.height, transform: "none" },
  };
}

// 각 대화의 마지막 스크롤 위치를 기억해요. 목록의 끝에 있을 때만 새 글을 따라가요.
export function useMessageList(key: string | null, lastId?: string) {
  const ref = useRef<HTMLOListElement>(null);
  const positions = useRef(new Map<string, { top: number; pinned: boolean; last?: string }>());
  const [pending, setPending] = useState(false);
  const jump = () => {
    const el = ref.current;
    if (!el || !key) return;
    el.scrollTop = el.scrollHeight;
    positions.current.set(key, { top: el.scrollTop, pinned: true, last: lastId });
    setPending(false);
  };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !key) return;
    const old = positions.current.get(key);
    if (old && !old.pinned) el.scrollTop = old.top;
    else jump();
    const observer = new ResizeObserver(() => {
      if (el.clientHeight && positions.current.get(key)?.pinned) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [key]);
  useLayoutEffect(() => {
    if (!key) return;
    const old = positions.current.get(key);
    if (!old || old.pinned) jump();
    else setPending(!!lastId && old.last !== lastId);
  }, [key, lastId]);
  const onScroll = () => {
    const el = ref.current;
    if (!el?.clientHeight || !key) return;
    const pinned = el.scrollHeight - el.clientHeight - el.scrollTop < 32;
    const last = pinned ? lastId : positions.current.get(key)?.last;
    positions.current.set(key, { top: el.scrollTop, pinned, last });
    if (pinned) setPending(false);
  };
  return { ref, pending, jump, onScroll };
}
