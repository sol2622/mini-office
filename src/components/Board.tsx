// 방 게시판: 같은 방 사람들이 짧은 글을 남겨요. 글은 서버(Durable Object)에 저장돼서 다시 들어와도 남아 있어요.
// 모든 글은 React 텍스트로만 그려요(HTML로 해석하지 않아서 XSS가 없어요). 줄바꿈은 CSS(white-space: pre-wrap)로 보여 줘요.
import { useState, type FormEvent } from "react";
import { BOARD_MAX_LEN, BOARD_MAX_LINES, BOARD_MAX_POSTS, cleanPost, type BoardPost } from "../shared/protocol";

const fmtTime = (ts: number) => new Date(ts).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function BoardPanel({ posts, me, onPost }: { posts: BoardPost[]; me: string | null; onPost: (text: string) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const len = [...text].length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanPost(text);
    if (!clean) {
      setError("올릴 내용을 입력해 주세요.");
      return;
    }
    onPost(clean);
    setText("");
    setError(null);
  };

  return (
    <div className="board" data-testid="board-panel">
      <ol className="board-list" data-testid="board-list" aria-label="게시판 글 목록(최신 글이 위)">
        {posts.length === 0 && <li className="empty">아직 글이 없어요. 첫 글을 남겨 보세요!</li>}
        {[...posts].reverse().map((p) => (
          <li key={p.id} className={p.userId === me ? "mine" : ""} data-testid="board-post">
            <div className="board-head">
              <b>{p.name}</b>
              <time dateTime={new Date(p.ts).toISOString()}>{fmtTime(p.ts)}</time>
            </div>
            <p className="board-text">{p.text}</p>
          </li>
        ))}
      </ol>
      <form onSubmit={submit} className="board-form">
        <textarea
          className="input"
          value={text}
          rows={2}
          maxLength={BOARD_MAX_LEN * 2}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          placeholder={`모두에게 남기는 글 (최대 ${BOARD_MAX_LEN}자 · ${BOARD_MAX_LINES}줄)`}
          aria-label="게시판 글 쓰기"
          data-testid="board-input"
        />
        <div className="board-foot">
          <span className={error || len > BOARD_MAX_LEN ? "help error" : "help"} data-testid="board-help">
            {error ?? (len > BOARD_MAX_LEN ? `${BOARD_MAX_LEN}자를 넘은 부분은 잘려요 (${len}자)` : `${len}/${BOARD_MAX_LEN} · 방마다 최근 ${BOARD_MAX_POSTS}개만 남아요`)}
          </span>
          <button className="btn btn-primary" type="submit" data-testid="board-submit">
            올리기
          </button>
        </div>
      </form>
    </div>
  );
}
