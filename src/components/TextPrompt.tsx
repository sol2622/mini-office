import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";

/** 할 일·일정처럼 짧은 글을 받는 창. 브라우저 기본 입력창 대신 화면 한가운데에 떠요. */
export function TextPrompt({
  open,
  title,
  hint,
  placeholder,
  confirm,
  testId,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  hint?: string;
  placeholder: string;
  confirm: string;
  testId: string;
  onConfirm: (text: string) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [value, setValue] = useState("");

  useEffect(() => {
    if (!open) return;
    setValue("");
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!open) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = value.trim().slice(0, 80);
    if (!text) return;
    onConfirm(text);
  };
  return createPortal(
    <div className="text-prompt-backdrop" role="presentation" data-testid={testId} onClick={() => closeRef.current()}>
      <form
        className="text-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <h2 id={titleId}>{title}</h2>
        {hint ? <p>{hint}</p> : null}
        <input
          ref={inputRef}
          className="input"
          data-testid={testId + "-input"}
          maxLength={80}
          placeholder={placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <div className="text-prompt-actions">
          <button type="button" className="btn" data-testid={testId + "-cancel"} onClick={() => closeRef.current()}>
            취소
          </button>
          <button type="submit" className="btn btn-primary" data-testid={testId + "-ok"} disabled={!value.trim()}>
            {confirm}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
