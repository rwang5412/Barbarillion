import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { TIERS, type TierKey } from "@barbarillion/rules";
import { api, type BankAnswer } from "../api";

// Rarest first, the order the list comes in.
const ORDER = [...TIERS].reverse();
const PAGE = 60;

function percent(share: number): string {
  const p = share * 100;
  return `${p < 1 ? p.toFixed(1) : Math.round(p)}%`;
}

/**
 * Every accepted answer to one finished prompt: how the day's answers split
 * across the tiers, then the list itself, filtered by tier or by search.
 * Loaded only when opened, and the server sends it only for a finished run.
 */
export function AnswerBank({ position, date, mine }: { position: number; date?: string; mine: string | null }) {
  const [answers, setAnswers] = useState<BankAnswer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tier, setTier] = useState<TierKey | null>(null);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let live = true;
    api.answers(position, date).then(
      (r) => live && setAnswers(r.answers),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [position, date]);

  const groups = useMemo(
    () =>
      ORDER.map((t) => {
        const own = (answers ?? []).filter((a) => a.tier === t.key);
        return { ...t, count: own.length, share: own.reduce((sum, a) => sum + a.share, 0) };
      }),
    [answers],
  );

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (answers ?? []).filter((a) => (!tier || a.tier === tier) && (!q || a.canonical.toLowerCase().includes(q)));
  }, [answers, tier, query]);

  if (failed) return <p className="bank__state">Couldn&rsquo;t load the answers. Close this row and open it again.</p>;
  if (!answers) return <p className="bank__state">Loading answers…</p>;

  const pick = (next: TierKey | null) => {
    setTier(next);
    setShown(PAGE);
  };

  return (
    <div className="bank">
      {/* How the day's answers split: each band is one tier's part of all answers given. */}
      <div className="spread" role="img" aria-label={groups.map((g) => `${g.name}: ${percent(g.share)} of answers`).join(", ")}>
        {groups.map((g) => g.count > 0 && <i key={g.key} className={`spread__band tier-bg--${g.key}`} style={{ flexGrow: g.share } as CSSProperties} />)}
      </div>
      <p className="spread__key">
        <span>Rarest</span>
        <span>Share of the day&rsquo;s answers</span>
        <span>Most common</span>
      </p>

      <div className="tierchips" role="group" aria-label="Show a tier">
        <button type="button" className="tierchip" aria-pressed={tier === null} onClick={() => pick(null)}>
          All <b>{answers.length}</b>
        </button>
        {groups.map((g) => (
          <button key={g.key} type="button" className={`tierchip tierchip--${g.key}`} aria-pressed={tier === g.key} disabled={!g.count} onClick={() => pick(g.key)}>
            <i className={`tierchip__dot tier-bg--${g.key}`} aria-hidden="true" />
            {g.key === "barbarillion" ? "Barbarillion" : g.name} <b>{g.count}</b>
          </button>
        ))}
      </div>

      <input
        className="bank__search"
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE);
        }}
        placeholder="Search the answers"
        aria-label="Search the answers"
        autoComplete="off"
        spellCheck={false}
      />

      {list.length === 0 ? (
        <p className="bank__state">No answer matches that. Clear the search or pick another tier.</p>
      ) : (
        <ul
          className="bank__list"
          tabIndex={0}
          aria-label="Answers"
          onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight > el.scrollHeight - 120) setShown((n) => Math.min(list.length, n + PAGE));
          }}
        >
          {list.slice(0, shown).map((a) => (
            <li key={a.canonical} className={`bank__row${a.canonical === mine ? " bank__row--mine" : ""}`}>
              <i className={`tierchip__dot tier-bg--${a.tier}`} aria-hidden="true" />
              <span className="bank__name">
                {a.canonical}
                {a.canonical === mine && <em>Yours</em>}
              </span>
              <span className={`bank__pts tier--${a.tier}`}>+{a.points}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="bank__count">
        {Math.min(shown, list.length)} of {list.length} {list.length === 1 ? "answer" : "answers"}
        {shown < list.length && <span>Scroll for more</span>}
      </p>
    </div>
  );
}
