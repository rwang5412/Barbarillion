import { useEffect, useState, type FormEvent } from "react";
import { MAX_INPUT_LENGTH, PROMPT_SECONDS, PROMPTS_PER_DAY } from "@barbarillion/rules";
import { api, ApiError, type Me } from "../api";
import { Leaderboard } from "./Leaderboard";

function dateLabel(date: string | null): string {
  if (!date) return "";
  // The date is already a Pacific calendar day from the server; format it as written.
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

const NAME_ERRORS: Record<number, string> = {
  409: "Someone already has that name.",
  422: "Names are 3 to 20 letters, digits, spaces, _ . or -",
};

interface Props {
  date: string | null;
  busy: boolean;
  onLaunch: () => void;
}

export function Landing({ date, busy, onLaunch }: Props) {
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

      <div className="howto">
        <p className="howto__tag">How to play</p>
        <p className="howto__box">
          {PROMPTS_PER_DAY} prompts, {PROMPT_SECONDS} seconds each.
          <br />
          Rarer answers score more.
          <br />
          Climb Storke Tower to the top.
          <br />
          One scored play per day.
        </p>
      </div>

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
          {note || (me && !canName ? "Leaderboard names need sign-in, which is not built yet." : "")}
        </p>
      </div>

      <button className="cta" disabled={busy || saving} autoFocus>
        <span>Start today&rsquo;s climb</span>
        <svg viewBox="0 0 34 24" width="34" height="24" aria-hidden="true">
          <path d="M2 12h28M21 3l9 9-9 9" fill="none" stroke="currentColor" strokeWidth="3.600" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <p className="datepill">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="2.500" y="4" width="15" height="13.500" rx="2" />
          <path d="M2.500 8.500h15M6.500 2v4M13.500 2v4" strokeLinecap="round" />
        </svg>
        <span>
          Barbarillion <span aria-hidden="true">·</span> {dateLabel(date)}
        </span>
      </p>
    </form>
  );
}
