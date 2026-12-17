import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from "react";

const mobile = "(max-width: 820px), (max-height: 520px)";

export function useChatPanel(open: boolean, thread: boolean, close: () => void, leaveThread: () => void) {
  const drawer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [width, setWidth] = useState(432);
  const [compact, setCompact] = useState(() => matchMedia(mobile).matches);
  const current = useRef({ thread, close, leaveThread });
  current.current = { thread, close, leaveThread };
  const back = () => thread ? leaveThread() : close();

  useLayoutEffect(() => {
    const media = matchMedia(mobile);
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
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

  const limit = () => Math.max(320, Math.min(640, window.innerWidth - 520));
  const resize = (value: number) => setWidth(Math.max(320, Math.min(limit(), value)));
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(window.innerWidth - e.clientX);
  };
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    resize((drawer.current?.offsetWidth ?? width) + (e.key === "ArrowLeft" ? 24 : -24));
  };
  return { drawer, opener, width, compact, back, drag, arrows, limit };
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
