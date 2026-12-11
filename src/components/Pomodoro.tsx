// 개인 뽀모도로 타이머: 집중(기본 25분) → 휴식(기본 5분). 서버에는 단계가 바뀔 때만 "남은 시간"을 한 번 보내고,
// 매초 갱신은 각 화면이 알아서 카운트다운해요.
import { useEffect, useRef, useState } from "react";
import { POMO_RANGE_MIN, clampPomoMin, type TimerPhase } from "../shared/protocol";
import { loadPomoSettings, savePomoSettings, type PomoSettings } from "../storage";

export interface PomoRun {
  phase: TimerPhase;
  /** 이 화면 시계(Date.now) 기준 종료 시각 */
  endsAt: number;
}

/** 개발 모드 전용: ?pomoMs=1500 이면 "1분"을 1.5초로 줄여서 테스트해요. 프로덕션에서는 항상 60000이에요. */
function msPerMinute() {
  if (!import.meta.env.DEV) return 60_000;
  const v = Number(new URLSearchParams(location.search).get("pomoMs"));
  return Number.isFinite(v) && v >= 1000 && v <= 60_000 ? v : 60_000;
}

export const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export interface PomodoroApi {
  run: PomoRun | null;
  settings: PomoSettings;
  setSettings: (s: PomoSettings) => void;
  start: () => void;
  stop: () => void;
  /** 재접속 직후 서버가 모르는 타이머를 다시 알려요 */
  resend: () => void;
}

export function usePomodoro(cb: {
  /** 단계가 시작될 때(ms = 그 단계의 남은 시간) / 멈췄을 때(null) */
  onPhase: (phase: TimerPhase | null, ms: number, why: "start" | "next" | "stop" | "done" | "resend") => void;
}): PomodoroApi {
  const [settings, setSettingsState] = useState<PomoSettings>(loadPomoSettings);
  const [run, setRun] = useState<PomoRun | null>(null);
  const runRef = useRef<PomoRun | null>(null);
  const setsRef = useRef(settings);
  setsRef.current = settings;
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const scale = useRef(msPerMinute()).current;

  const begin = (phase: TimerPhase, why: "start" | "next") => {
    const ms = setsRef.current[phase] * scale;
    const r = { phase, endsAt: Date.now() + ms };
    runRef.current = r;
    setRun(r);
    cbRef.current.onPhase(phase, ms, why);
  };

  const end = (why: "stop" | "done") => {
    runRef.current = null;
    setRun(null);
    cbRef.current.onPhase(null, 0, why);
  };

  // 단계가 끝났는지 0.25초마다 확인(집중 → 휴식 → 끝)
  useEffect(() => {
    const id = window.setInterval(() => {
      const r = runRef.current;
      if (!r || Date.now() < r.endsAt) return;
      if (r.phase === "focus") begin("break", "next");
      else end("done");
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  return {
    run,
    settings,
    setSettings: (s) => {
      const clean = { focus: clampPomoMin("focus", s.focus), break: clampPomoMin("break", s.break) };
      setSettingsState(clean);
      savePomoSettings(clean);
    },
    start: () => begin("focus", "start"),
    stop: () => end("stop"),
    resend: () => {
      const r = runRef.current;
      if (r && r.endsAt - Date.now() >= 1000) cbRef.current.onPhase(r.phase, r.endsAt - Date.now(), "resend");
    },
  };
}

export function PomodoroPanel({ pomo }: { pomo: PomodoroApi }) {
  const [, force] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => force((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);
  const { run, settings } = pomo;
  const scale = useRef(msPerMinute()).current;
  const left = run ? run.endsAt - Date.now() : settings.focus * scale;
  const label = !run ? "대기 중" : run.phase === "focus" ? "집중 중" : "휴식 중";
  const num = (phase: TimerPhase, id: string, name: string) => (
    <label className="pomo-field">
      {name}
      <MinutesInput testId={id} phase={phase} value={settings[phase]} disabled={!!run} onCommit={(v) => pomo.setSettings({ ...settings, [phase]: v })} />
      분
    </label>
  );
  return (
    <section className="card panel pomo" data-testid="pomo-panel" aria-label="뽀모도로 타이머">
      <h2>
        🍅 뽀모도로 <span className={run ? `pomo-phase ${run.phase}` : "pomo-phase"} data-testid="pomo-phase">{label}</span>
      </h2>
      <div className="pomo-row">
        <div className="pomo-time" data-testid="pomo-time" role="timer" aria-live="off">
          {fmt(left)}
        </div>
        {run ? (
          <button className="btn" data-testid="pomo-stop" onClick={pomo.stop}>
            {run.phase === "focus" ? "그만하기" : "휴식 끝내기"}
          </button>
        ) : (
          <button className="btn btn-primary" data-testid="pomo-start" onClick={pomo.start}>
            집중 시작
          </button>
        )}
      </div>
      <div className="pomo-set">
        {num("focus", "pomo-focus-min", "집중")}
        {num("break", "pomo-break-min", "휴식")}
      </div>
    </section>
  );
}

/** 분 입력: 타이핑하는 동안은 그대로 두고, 값이 숫자면 범위 안으로 맞춰 저장해요. 칸을 벗어나면 저장된 값으로 정리해요. */
function MinutesInput({ phase, value, disabled, onCommit, testId }: { phase: TimerPhase; value: number; disabled: boolean; onCommit: (v: number) => void; testId: string }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      inputMode="numeric"
      data-testid={testId}
      min={POMO_RANGE_MIN[phase].min}
      max={POMO_RANGE_MIN[phase].max}
      value={text}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        if (e.target.value.trim() !== "" && Number.isFinite(Number(e.target.value))) onCommit(clampPomoMin(phase, e.target.value));
      }}
      onBlur={() => setText(String(value))}
    />
  );
}
