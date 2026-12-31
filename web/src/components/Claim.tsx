import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError, type Leaderboard } from "../api";

const ERRORS: Record<number, string> = {
  409: "Someone already has that name.",
  422: "That name can\u2019t be used. Try another, up to 20 characters.",
};

/**
 * On the end screen of today's run: a player without a name is on the board as
 * Anonymous, and this is where they can put a name to the score they just made.
 * It shows nothing to a player who already has one. The rank is worked out from
 * the board's own `totals`, and only once the server has opened the board.
 */
export function Claim({ points }: { points: number }) {
  const [named, setNamed] = useState<string | null | undefined>(undefined); // undefined: not known yet
  const [claimed, setClaimed] = useState(false);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    api.me().then(
      (me) => alive && setNamed(me.displayName),
      () => undefined, // the end screen is whole without it
    );
    api.leaderboard().then(
      (b) => alive && setBoard(b),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  if (named === undefined || (named !== null && !claimed)) return null;

  const rank = board?.open ? 1 + board.totals.reduce((sum, t) => sum + (t.points > points ? t.players : 0), 0) : null;
  const place = rank ? `You\u2019re #${rank} today` : "Your score is on today\u2019s board";

  if (claimed) {
    return (
      <p className="claim claim--done" role="status">
        {place} as <strong>{named}</strong>.
      </p>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const wanted = name.trim();
    if (!wanted) {
      setNote("Type a name first.");
      return;
    }
    setSaving(true);
    try {
      const me = await api.setName(wanted);
      setNamed(me.displayName);
      setClaimed(true);
    } catch (error) {
      setNote((error instanceof ApiError && ERRORS[error.status]) || "Could not save that name. Try again.");
    }
    setSaving(false);
  }

  return (
    <form className="claim" onSubmit={submit} aria-labelledby="claim-title">
      <p id="claim-title" className="claim__title">
        {place} as Anonymous. Add a name to claim it.
      </p>
      <div className="claim__row">
        <input
          className="claim__field"
          name="displayName"
          aria-labelledby="claim-title"
          aria-describedby="claim-note"
          autoComplete="nickname"
          maxLength={20}
          placeholder="Your name"
          value={name}
          disabled={saving}
          onChange={(e) => {
            setName(e.target.value);
            setNote("");
          }}
        />
        <button className="btn" disabled={saving}>
          Claim
        </button>
      </div>
      <p id="claim-note" className="claim__note" role={note ? "alert" : undefined}>
        {note}
      </p>
    </form>
  );
}
