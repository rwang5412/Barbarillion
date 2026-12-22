import { useEffect, useState, type FormEvent } from "react";
import { MAX_INPUT_LENGTH, PROMPT_SECONDS, PROMPTS_PER_DAY } from "@barbarillion/rules";
import { api, ApiError, type Me, type RunStatus } from "../api";
import { dayLabel } from "./Calendar";
import { Feedback } from "./Feedback";
import { Leaderboard } from "./Leaderboard";
import { ResetCountdown } from "./ResetCountdown";
import type { World } from "../world";

const NAME_ERRORS: Record<number, string> = {
  409: "Someone already has that name.",
  422: "Names are 3 to 20 letters, digits, spaces, _ . or -",
};

interface Props {
  busy: boolean;
  run: RunStatus;
  /** The earlier day being played, or null for today. */
  archive: string | null;
  onLaunch: () => void;
  words: World["words"];
}


const ARCHIVE_CTA: Record<RunStatus, string> = {
  not_started: "Play",
  in_progress: "Resume",
  complete: "See",
};

export function Landing({ busy, run, archive, onLaunch, words }: Props) {
  const cta: Record<RunStatus, string> = { not_started: words.begin, in_progress: words.resume, complete: words.see };
  const [me, setMe] = useState<Me | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api.me().then(
      (next) => {
        if (!alive) return;
        setMe(next);
        setName(next.displayName ?? "");
      },
      () => alive && setMe({ displayName: null }),
    );
    return () => {
      alive = false;
    };
  }, []);

  // Enter starts the game from anywhere on the page, so nothing has to be
  // focused for it and Tab still reaches the name field first.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Enter" || event.defaultPrevented || document.activeElement !== document.body) return;
      if (document.querySelector("dialog[open]")) return;
      document.querySelector<HTMLFormElement>("form.landing")?.requestSubmit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const wanted = name.trim();
    if (wanted && wanted !== (me?.displayName ?? "")) {
      setSaving(true);
      try {
        setMe(await api.setName(wanted));
      } catch (error) {
        setNote((error instanceof ApiError && NAME_ERRORS[error.status]) || "Could not save that name. Try again.");
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    onLaunch();
  }

  return (
    <form className="landing" onSubmit={submit} aria-labelledby="wordmark">
      <h1 id="wordmark" className="sr-only">
        Barbarillion, UC Santa Barbara edition
      </h1>

      <p className="reset">
        <span>New prompts in</span>
        <ResetCountdown reloadAtZero />
      </p>

      <Leaderboard />

      {/* How it works, read at the moment of deciding. The dive shows it here; the tower has its own. */}
      <p className="landing__facts">
        {PROMPTS_PER_DAY} prompts <i>·</i> {PROMPT_SECONDS} seconds each <i>·</i> {words.rarer}
      </p>

      <div className="namebox">
        <label htmlFor="player-name">Your name:</label>
        <input
          id="player-name"
          name="displayName"
          autoComplete="nickname"
          maxLength={Math.min(20, MAX_INPUT_LENGTH)}
          placeholder="Anonymous"
          value={name}
          disabled={saving}
          aria-describedby="name-note"
          onChange={(e) => {
            setName(e.target.value);
            setNote("");
          }}
        />
        <p id="name-note" className="namebox__note" role={note ? "alert" : undefined}>
          {note || "Add a name to appear on today\u2019s ranking."}
        </p>
      </div>

      <button className="cta" disabled={busy || saving}>
        <span>{archive ? `${ARCHIVE_CTA[run]} ${dayLabel(archive)}` : cta[run]}</span>
        <svg viewBox="0 0 34 24" width="34" height="24" aria-hidden="true">
          <path d="M2 12h28M21 3l9 9-9 9" fill="none" stroke="currentColor" strokeWidth="3.600" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <button type="button" className="party" disabled>
        <span>DP Party</span>
        <em>Coming soon</em>
      </button>

      <Feedback />
    </form>
  );
}
