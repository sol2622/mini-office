import { useState, type FormEvent } from "react";
import { NAME_MAX, NAME_MIN, validateName, type AvatarConfig } from "../shared/avatar";
import { loadAccount } from "../storage";
import { AvatarPreview } from "./AvatarPreview";
const testPage = typeof location !== "undefined" && location.pathname.startsWith("/test");

/**
 * rename이 있으면 "이름이 겹쳐서 이름만 다시 받는" 화면이에요. 저장된 미니미는 그대로 두고 보여 줘요.
 * 같은 이름이 이 브라우저에 저장돼 있으면 로그인(바로 입장)해요.
 */
export function EntryScreen({ onGuest, rename }: { onGuest: (name: string) => void; rename?: { taken: string; avatar: AvatarConfig } }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const parsed = validateName(name);
  const existing = !rename && parsed.ok ? loadAccount(parsed.name) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    onGuest(parsed.name);
  };

  return (
    <main className="entry">
      <div className="card entry-card">
        <div className="logo">
          <span className="logo-dot" />
          미니오피스
        </div>
        <p className="tagline">{testPage ? "캐릭터를 골라 함께 일하는 작은 사무실" : "미니미로 출근해서, 다 같이 일하는 작은 사무실"}</p>

        {rename ? (
          <div className="rename-intro" data-testid="rename-intro">
            <AvatarPreview avatar={rename.avatar} scale={4} walk={false} />
            <p>
              '{rename.taken}' 이름은 이 방에서 이미 쓰고 있어요.
              <br />
              {testPage ? "캐릭터" : "미니미"}는 그대로 두고 이름만 다시 정해 주세요.
            </p>
          </div>
        ) : (
          <>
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
          </>
        )}

        <form onSubmit={submit} className="guest-form" noValidate>
          <label htmlFor="guest-name" className="label">
            {rename ? "새 이름" : "이름으로 입장"}
          </label>
          <input
            id="guest-name"
            autoFocus={!!rename}
            className="input"
            value={name}
            maxLength={NAME_MAX + 4}
            placeholder={`이름 (${NAME_MIN}~${NAME_MAX}자)`}
            autoComplete="username"
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            aria-invalid={!!error}
            aria-describedby="guest-help"
          />
          <p id="guest-help" className={error ? "help error" : "help"}>
            {error ??
              (rename
                ? "이 이름으로 바로 입장해요."
                : existing
                  ? `'${existing.name}' 저장 기록이 있어요. 바로 입장해요.`
                  : testPage ? "이름을 정한 뒤 일러스트 캐릭터를 고를 수 있어요." : "이름만 정하면 미니미를 만들고, 같은 이름으로 다시 들어오면 이어져요.")}
          </p>
          <button className="btn btn-primary" type="submit">
            {rename ? "이 이름으로 입장하기" : existing ? "로그인" : testPage ? "다음: 캐릭터 선택" : "다음: 미니미 만들기"}
          </button>
        </form>
      </div>
      <p className="foot">테스트판 · 게스트 정보는 이 브라우저에만 저장돼요</p>
    </main>
  );
}
