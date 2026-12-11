// 터치 기기용 가상 조이스틱. 손가락 위치를 화면 방향 8방향(각 -1/0/1)으로 바꿔 씬에 알려요.
// 이동 자체는 키보드와 같은 경로(OfficeScene.stepMe)라서 서버 검증·전송 간격도 똑같아요.
import { useEffect, useRef, useState } from "react";

const RADIUS = 42; // 노브가 움직이는 최대 거리(px)
const DEAD = 0.28; // 이 비율보다 작게 밀면 멈춘 걸로 봐요

/** 벡터(화면 좌표, y 아래쪽) → 8방향. 데드존 안이면 (0,0). */
export function snap8(dx: number, dy: number): [number, number] {
  const d = Math.hypot(dx, dy);
  if (d < RADIUS * DEAD) return [0, 0];
  const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [Math.round(Math.cos(a)), Math.round(Math.sin(a))];
}

/** 터치 기기인가요? (마우스만 있는 데스크톱에서는 숨겨요) */
export function isTouchDevice() {
  if (typeof window === "undefined") return false;
  return navigator.maxTouchPoints > 0 || window.matchMedia?.("(any-pointer: coarse)").matches === true;
}

export function Joystick({ onDir }: { onDir: (sx: number, sy: number) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const pid = useRef<number | null>(null);
  const last = useRef<[number, number]>([0, 0]);
  const [knob, setKnob] = useState<[number, number]>([0, 0]);
  const [dir, setDir] = useState<[number, number]>([0, 0]);
  const cb = useRef(onDir);
  cb.current = onDir;

  const emit = (v: [number, number]) => {
    if (v[0] !== last.current[0] || v[1] !== last.current[1]) {
      last.current = v;
      setDir(v);
      cb.current(v[0], v[1]);
    }
  };
  const release = () => {
    pid.current = null;
    setKnob([0, 0]);
    emit([0, 0]);
  };

  useEffect(() => {
    // 앱이 가려지거나 컴포넌트가 사라지면 멈춰요
    const stop = () => {
      if (pid.current !== null) release();
    };
    document.addEventListener("visibilitychange", stop);
    window.addEventListener("blur", stop);
    return () => {
      document.removeEventListener("visibilitychange", stop);
      window.removeEventListener("blur", stop);
      cb.current(0, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const track = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy);
    if (d > RADIUS) {
      dx = (dx / d) * RADIUS;
      dy = (dy / d) * RADIUS;
    }
    setKnob([dx, dy]);
    emit(snap8(dx, dy));
  };

  return (
    <div
      ref={base}
      className="joystick"
      data-testid="joystick"
      data-dir={`${dir[0]},${dir[1]}`}
      role="application"
      aria-label="가상 조이스틱: 누른 채로 방향을 밀면 걸어가요"
      onPointerDown={(e) => {
        if (pid.current !== null) return;
        pid.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pid.current) track(e);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === pid.current) release();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === pid.current) release();
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === pid.current) release();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="joy-arrows" aria-hidden>
        <i>▲</i>
        <i>▶</i>
        <i>▼</i>
        <i>◀</i>
      </span>
      <span className="joy-knob" style={{ transform: `translate(${knob[0]}px, ${knob[1]}px)` }} />
    </div>
  );
}
