import { useEffect, useState, type FormEvent } from "react";
import { MAX_INPUT_LENGTH } from "@barbarillion/rules";
import { api, ApiError, type Me, type RunStatus } from "../api";
import { dayLabel } from "./Calendar";
import { Feedback } from "./Feedback";
import { Leaderboard } from "./Leaderboard";
import { ResetCountdown } from "./ResetCountdown";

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
}

const CTA: Record<RunStatus, string> = {
  not_started: "Begin ascent",
  in_progress: "Resume ascent",
  complete: "See today's climb",
};

const ARCHIVE_CTA: Record<RunStatus, string> = {
  not_started: "Play",
  in_progress: "Resume",
  complete: "See",
};

export function Landing({ busy, run, archive, onLaunch }: Props) {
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
      () => alive && setMe({ signedIn: false, displayName: null }),
    );
    return () => {
      alive = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const wanted = name.trim();
    if (me?.signedIn && wanted && wanted !== me.displayName) {
      setSaving(true);
      try {
        setMe({ signedIn: true, ...(await api.setName(wanted)) });
      } catch (error) {
        setNote((error instanceof ApiError && NAME_ERRORS[error.status]) || "Could not save that name. Try again.");
        setSaving(false);
        return;
      }
      setSaving(false);
    }
    onLaunch();
  }

  const canName = me?.signedIn === true;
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

      <div className="namebox">
        <label htmlFor="player-name">Your name:</label>
        <input
          id="player-name"
          name="displayName"
          autoComplete="nickname"
          maxLength={Math.min(20, MAX_INPUT_LENGTH)}
          placeholder={canName ? "You" : "Anonymous"}
          value={name}
          disabled={!canName}
          aria-describedby="name-note"
          onChange={(e) => {
            setName(e.target.value);
            setNote("");
          }}
        />
        <p id="name-note" className="namebox__note" role={note ? "alert" : undefined}>
          {note || (me && !canName ? "Ranked names need sign-in, which is not built yet." : "")}
        </p>
      </div>

      <button className="cta" disabled={busy || saving} autoFocus>
        <span>{archive ? `${ARCHIVE_CTA[run]} ${dayLabel(archive)}` : CTA[run]}</span>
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
