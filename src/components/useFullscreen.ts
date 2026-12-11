// 전체화면 버튼 로직. Fullscreen API(접두사 포함)가 있으면 쓰고, 없거나(iOS 아이폰 Safari) 실패하면
// 앱을 화면 가득(100dvh/100vw, fixed) 채우는 '가짜 전체화면'으로 대신해요.
import { useCallback, useEffect, useState } from "react";

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => Promise<void> | void; webkitFullscreenEnabled?: boolean };
type FsEl = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

const realElement = () => {
  const d = document as FsDoc;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
};

/** 이 브라우저에서 진짜 Fullscreen API를 쓸 수 있나요? */
export function fullscreenSupported() {
  const d = document as FsDoc;
  const el = document.documentElement as FsEl;
  return (d.fullscreenEnabled === true && typeof el.requestFullscreen === "function") || (d.webkitFullscreenEnabled === true && typeof el.webkitRequestFullscreen === "function");
}

/** 홈 화면(PWA)으로 열려 이미 전체화면처럼 보이는 상태인가요? */
export function isStandalone() {
  const m = (q: string) => window.matchMedia?.(q).matches === true;
  // Fullscreen API로 전체화면이 된 경우에도 display-mode: fullscreen이 맞으니, 그건 홈 화면 앱이 아니에요.
  return m("(display-mode: standalone)") || (m("(display-mode: fullscreen)") && !realElement()) || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function useFullscreen(target: React.RefObject<HTMLElement | null>) {
  const [real, setReal] = useState(() => !!realElement());
  const [fake, setFake] = useState(false);
  const [supported] = useState(fullscreenSupported);

  // 브라우저가 알려 주는 상태 변화(Esc로 나가기 등)를 그대로 반영해요.
  useEffect(() => {
    const sync = () => setReal(!!realElement());
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("webkitfullscreenchange", sync);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      document.removeEventListener("webkitfullscreenchange", sync);
    };
  }, []);

  // 가짜 전체화면은 Esc로도 나갈 수 있어요
  useEffect(() => {
    if (!fake) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFake(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fake]);

  const toggle = useCallback(async () => {
    const d = document as FsDoc;
    if (realElement()) {
      try {
        await (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
      } catch {
        /* 이미 나갔으면 무시 */
      }
      return;
    }
    if (fake) {
      setFake(false);
      return;
    }
    const el = (target.current ?? document.documentElement) as FsEl;
    if (supported) {
      try {
        await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen?.());
        return;
      } catch {
        /* 거절·실패 → 아래 대체 동작 */
      }
    }
    setFake(true);
  }, [fake, supported, target]);

  return { active: real || fake, real, fake, supported, toggle };
}
