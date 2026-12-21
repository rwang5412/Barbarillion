import { PROMPT_SECONDS, PROMPTS_PER_DAY } from "@barbarillion/rules";
import type { World } from "../worlds";
import { Leaderboard } from "./Leaderboard";
import { WorldSwitch } from "./WorldSwitch";

function Hibiscus() {
  return (
    <svg className="brand__flower" viewBox="0 0 64 64" aria-hidden="true">
      {[0, 72, 144, 216, 288].map((a) => (
        <path key={a} transform={`rotate(${a} 32 32)`} d="M32 31C22 26 19 13 32 5c13 8 10 21 0 26z" fill="#fbe4ec" stroke="#e9a9bf" strokeWidth="1.2" />
      ))}
      <circle cx="32" cy="32" r="5" fill="#e0527f" />
      <path d="M32 32l11-13" stroke="#f0b429" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="43.5" cy="18.5" r="2.6" fill="#f0b429" />
    </svg>
  );
}

interface Props {
  world: World;
  leaving: boolean;
  busy: boolean;
  onLaunch: () => void;
}

export function Landing({ world, leaving, busy, onLaunch }: Props) {
  return (
    <section className={leaving ? "landing is-leaving" : "landing"} aria-labelledby="wordmark">
      <div className="brand">
        <Hibiscus />
        <h1 id="wordmark" className="wordmark">
          Barbarillion
        </h1>
        <svg className="brand__swash" viewBox="0 0 400 22" aria-hidden="true">
          <path d="M4 12C60 26 96 2 150 10s88 14 130 4 76-8 116 0" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
        </svg>
        <p className="brand__place">{world.place}</p>
        <p className="launch__pitch">
          {PROMPTS_PER_DAY} prompts. {PROMPT_SECONDS} seconds each. {world.pitch}
        </p>
      </div>

      <Leaderboard />

      <div className="launch">
        <WorldSwitch name="world-landing" />
        <button type="button" className="cta" onClick={onLaunch} disabled={busy || leaving} autoFocus>
          <span>{world.cta}</span>
          <span className="cta__arrow" aria-hidden="true">
            <svg viewBox="0 0 16 16" width="16" height="16">
              <path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </button>
      </div>
    </section>
  );
}
