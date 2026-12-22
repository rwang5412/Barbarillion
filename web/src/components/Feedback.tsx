import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, ApiError } from "../api";

const MAX = 1000;
const KINDS = [
  { key: "idea", label: "Question idea", hint: "A prompt you'd like to see, e.g. \u201cName a bike path on campus\u201d." },
  { key: "feedback", label: "Feedback", hint: "What's broken, confusing or missing." },
] as const;
type Kind = (typeof KINDS)[number]["key"];

/**
 * The landing page's feedback button and its box. A note is the kind and the
 * text only: nothing about the sender goes with it.
 */
export function Feedback() {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [kind, setKind] = useState<Kind>("idea");
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const ready = text.trim().length >= 3 && state === "idle";

  function open() {
    if (state === "sent") setState("idle");
    setError("");
    dialog.current?.showModal();
    field.current?.focus();
  }

  async function send() {
    if (!ready) return;
    setState("sending");
    setError("");
    try {
      await api.feedback(kind, text.trim());
      setText("");
      setState("sent");
    } catch (err) {
      setState("idle");
      setError(
        err instanceof ApiError && err.status === 429
          ? "That's a lot of notes in one hour. Try again later."
          : "Couldn't send that. Check your connection and try again.",
      );
    }
  }

  return (
    <>
      <button type="button" className="feedback" onClick={open}>
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter">
          <path d="M3 4h14v9H9l-4 3.5V13H3z" />
        </svg>
        <span>Feedback &amp; question ideas</span>
      </button>

      {/* Outside the landing form: its children are laid out by position, and forms cannot nest. */}
      {createPortal(
      <dialog ref={dialog} className="sheet" aria-labelledby="feedback-title">
        <h2 id="feedback-title">Tell us something</h2>
        {state === "sent" ? (
          <>
            <p className="sheet__lede" role="status">
              Sent. Thanks, we read every one.
            </p>
            <div className="sheet__actions">
              <button
                type="button"
                className="btn btn--quiet"
                onClick={() => {
                  setState("idle");
                  requestAnimationFrame(() => field.current?.focus());
                }}
              >
                Send another
              </button>
              <button type="button" className="btn" autoFocus onClick={() => dialog.current?.close()}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="kinds" role="radiogroup" aria-label="What is it?">
              {KINDS.map((k) => (
                <button key={k.key} type="button" role="radio" aria-checked={kind === k.key} className="kind" onClick={() => setKind(k.key)}>
                  {k.label}
                </button>
              ))}
            </div>
            <label className="sheet__lede" htmlFor="feedback-text">
              {KINDS.find((k) => k.key === kind)!.hint}
            </label>
            <textarea
              ref={field}
              id="feedback-text"
              className="feedback__text"
              rows={5}
              maxLength={MAX}
              value={text}
              aria-describedby="feedback-note"
              onChange={(e) => setText(e.target.value)}
            />
            <p id="feedback-note" className="feedback__note" role={error ? "alert" : undefined}>
              {error || "Sent without your name. Please leave out anyone's personal details."}
              <span>
                {text.length}/{MAX}
              </span>
            </p>
            <div className="sheet__actions">
              <button type="button" className="btn btn--quiet" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button type="button" className="btn" disabled={!ready} onClick={send}>
                {state === "sending" ? "Sending…" : "Send"}
              </button>
            </div>
          </>
        )}
      </dialog>,
        document.body,
      )}
    </>
  );
}
