import { useEffect, useState, type FormEvent } from "react";
import { MAX_INPUT_LENGTH, PROMPT_SECONDS, PROMPTS_PER_DAY } from "@barbarillion/rules";
import { api, ApiError, type Me, type RunStatus } from "../api";
import { dayLabel } from "./Calendar";
import { Feedback } from "./Feedback";
import { Leaderboard } from "./Leaderboard";
import { ResetCountdown } from "./ResetCountdown";
import { OPENS, OPENS_LABEL, type World } from "../world";

const NAME_ERRORS: Record<number, string> = {
  409: "Someone already has that name.",
  422: "That name can\u2019t be used. Try another, up to 20 characters.",
};

interface Props {
  busy: boolean;
  run: RunStatus;
  /** The earlier day being played, or null for today. */
  archive: string | null;
  /** Today's Pacific date from the server, or null until it has answered. */
  today: string | null;
  onLaunch: () => void;
  words: World["words"];
}


const ARCHIVE_CTA: Record<RunStatus, string> = {
  not_started: "Play",
  in_progress: "Resume",
  complete: "See",
};

export function Landing({ busy, run, archive, today, onLaunch, words }: Props) {
  // Before opening day the button is an announcement, for today and for earlier days alike.
  const waiting = today !== null && today < OPENS;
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

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (waiting) return;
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

      {/* How it works, read at the moment of deciding. */}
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
          {note || "No name? You\u2019re ranked as Anonymous."}
        </p>
      </div>

      <button className="cta" disabled={waiting || busy || saving} data-waiting={waiting ? "" : undefined}>
        <span>{waiting ? OPENS_LABEL : archive ? `${ARCHIVE_CTA[run]} ${dayLabel(archive)}` : cta[run]}</span>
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
