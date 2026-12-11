import { useState, type FormEvent } from "react";
import { NAME_MAX, NAME_MIN, validateName } from "../shared/avatar";

export function EntryScreen({ onGuest }: { onGuest: (name: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = validateName(name);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    onGuest(r.name);
  };

  return (
    <main className="entry">
      <div className="card entry-card">
        <div className="logo">
          <span className="logo-dot" />
          미니오피스
        </div>
        <p className="tagline">미니미로 출근해서, 다 같이 일하는 작은 사무실</p>

        <button className="btn btn-google" disabled aria-disabled="true" title="준비 중이에요">
          <span className="g-icon" aria-hidden>
            G
          </span>
          Google로 로그인
          <span className="badge">준비 중</span>
        </button>

        <div className="divider">
          <span>또는</span>
        </div>

        <form onSubmit={submit} className="guest-form" noValidate>
          <label htmlFor="guest-name" className="label">
            게스트로 입장
          </label>
          <input
            id="guest-name"
            className="input"
            value={name}
            maxLength={NAME_MAX + 4}
            placeholder={`이름 (${NAME_MIN}~${NAME_MAX}자)`}
            autoComplete="off"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            aria-invalid={!!error}
            aria-describedby="guest-help"
          />
          <p id="guest-help" className={error ? "help error" : "help"}>
            {error ?? "이름만 정하면 바로 미니미를 만들 수 있어요."}
          </p>
          <button className="btn btn-primary" type="submit">
            다음: 미니미 만들기
          </button>
        </form>
      </div>
      <p className="foot">테스트판 · 게스트 정보는 이 브라우저에만 저장돼요</p>
    </main>
  );
}
