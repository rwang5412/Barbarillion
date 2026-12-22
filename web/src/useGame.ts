// Shared by every day: game state and the calls that move it forward.
// The server owns every rule. This hook only tracks which screen to show.

import { useCallback, useEffect, useRef, useState } from "react";
import { settings } from "./settings";
import { DAY_NAMES, type DayName } from "@barbarillion/rules";
import { api, ApiError, type AnswerResult, type RunStatus, type Summary } from "./api";

export interface ActivePrompt {
  promptId: string;
  position: number;
  total: number;
  text: string;
  /** The server's deadline, shifted onto this device's clock. Display only. */
  deadlineAt: number;
}

export interface RoundResult extends AnswerResult {
  missed: boolean; // the clock ran out before an answer was sent
  position: number;
  total: number;
}

export type GameError = "unreachable" | "unavailable";

export type Phase = "loading" | "start" | "prompt" | "result" | "end" | "error";

interface State {
  phase: Phase;
  day: DayName | null;
  date: string | null;
  prompt: ActivePrompt | null;
  result: RoundResult | null;
  summary: Summary | null;
  error: GameError | null;
  busy: boolean;
  /** Results seen in this page load, by prompt position. Display only. */
  history: Record<number, RoundResult>;
  /**
   * Points a resumed run had already earned before this page load, so the
   * score and the scene pick up where the player left off. Null when the
   * server could not say. Display only.
   */
  carried: number | null;
  /** Answers the server turned away on the current prompt. Display only. */
  rejected: number;
  /** The server is taking no more tries on the current prompt. */
  outOfTries: boolean;
  /** Where the run stood when the day was opened. Decides the landing button's wording. */
  run: RunStatus;
  /** The earlier day being played, picked from the calendar. Null means today. */
  archive: string | null;
}

const initial: State = {
  phase: "loading",
  day: null,
  date: null,
  prompt: null,
  result: null,
  summary: null,
  error: null,
  busy: false,
  history: {},
  carried: 0,
  rejected: 0,
  outOfTries: false,
  run: "not_started",
  archive: null,
};

export interface Game extends State {
  start: () => void;
  submit: (text: string) => void;
  expire: () => void;
  next: () => void;
  retry: () => void;
  devReset: () => void;
  /** Switches to another day from the calendar; null goes back to today. */
  home: () => void;
  openDay: (date: string | null) => void;
}

/** Dev builds only: `?day=friday` previews another day's design. */
function dayOverride(): DayName | null {
  if (!import.meta.env.DEV) return null;
  const wanted = new URLSearchParams(window.location.search).get("day");
  return DAY_NAMES.find((d) => d === wanted) ?? null;
}

export function useGame(): Game {
  const [state, setState] = useState<State>(initial);
  const inFlight = useRef(false);
  const promptRef = useRef<ActivePrompt | null>(null);
  promptRef.current = state.prompt;
  const archiveRef = useRef<string | null>(null);

  const fail = useCallback((err: unknown) => {
    const error: GameError = err instanceof ApiError && err.status > 0 ? "unavailable" : "unreachable";
    setState((s) => ({ ...s, phase: "error", error, busy: false }));
  }, []);

  /** Runs one server call at a time, so a double tap can never send twice. */
  const guarded = useCallback(
    async (work: () => Promise<void>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      setState((s) => ({ ...s, busy: true }));
      try {
        await work();
      } catch (err) {
        fail(err);
      } finally {
        inFlight.current = false;
        setState((s) => (s.busy ? { ...s, busy: false } : s));
      }
    },
    [fail],
  );

  const showSummary = useCallback(async () => {
    const summary = await api.summary(archiveRef.current ?? undefined);
    setState((s) => ({ ...s, phase: "end", summary, prompt: null, result: null }));
  }, []);

  const showNext = useCallback(async () => {
    try {
      const p = await api.next(archiveRef.current ?? undefined);
      const clockOffset = p.now - Date.now();
      setState((s) => ({
        ...s,
        phase: "prompt",
        result: null,
        rejected: 0,
        outOfTries: false,
        prompt: {
          promptId: p.promptId,
          position: p.position,
          total: p.total,
          text: p.text,
          deadlineAt: p.deadline - clockOffset,
        },
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) await showSummary();
      else throw err;
    }
  }, [showSummary]);

  const load = useCallback(
    () =>
      guarded(async () => {
        const today = await api.today(archiveRef.current ?? undefined);
        const day = dayOverride() ?? today.day;
        setState((s) => ({ ...s, day, date: today.date, error: null }));
        // The page always opens on the landing screen. A run in progress or a
        // finished one is picked up from its button, never on its own (G8).
        // A run in progress: ask what it has earned so far, which the calendar
        // reports per day, so resuming starts from that score and depth.
        let earned: number | null = 0;
        if (today.run === "in_progress") {
          try {
            const { days } = await api.calendar();
            earned = days.find((d) => d.date === today.date)?.points ?? null;
          } catch {
            earned = null;
          }
        }
        setState((s) => {
          const seen = Object.values(s.history).reduce((sum, r) => sum + r.points, 0);
          return { ...s, phase: "start", run: today.run, carried: earned === null ? null : Math.max(0, earned - seen) };
        });
      }),
    [guarded],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const answer = useCallback(
    (text: string, missed: boolean) =>
      guarded(async () => {
        const prompt = promptRef.current;
        if (!prompt) return;
        const { position, total } = prompt;
        try {
          const r = await api.answer(prompt.promptId, text, !settings.get("spelling"));
          if (r.retry) {
            // Not in the bank. The prompt and its clock carry on.
            setState((s) => ({ ...s, rejected: s.rejected + 1 }));
            return;
          }
          const result = { ...r, missed, position, total };
          setState((s) => ({ ...s, phase: "result", result, history: { ...s.history, [position]: result } }));
        } catch (err) {
          if (err instanceof ApiError && err.status === 410) {
            const none = { correct: false, canonical: null, share: null, tier: null, points: 0, retry: false, corrected: false };
            const result = { ...none, missed: true, position, total };
            setState((s) => ({ ...s, phase: "result", result, history: { ...s.history, [position]: result } }));
          } else if (err instanceof ApiError && err.status === 429) {
            setState((s) => ({ ...s, outOfTries: true }));
          } else if (err instanceof ApiError && err.status === 409) {
            await showNext(); // already answered, e.g. in another tab
          } else throw err;
        }
      }),
    [guarded, showNext],
  );

  return {
    ...state,
    start: useCallback(() => void guarded(showNext), [guarded, showNext]),
    submit: useCallback((text: string) => void answer(text, false), [answer]),
    // Sends an empty answer so the server closes the prompt; it scores 0.
    expire: useCallback(() => void answer("", true), [answer]),
    next: useCallback(() => void guarded(showNext), [guarded, showNext]),
    retry: useCallback(() => {
      setState((s) => ({ ...s, phase: "loading", error: null }));
      void load();
    }, [load]),
    // Back to the landing page. The run is kept by the server and is picked
    // up again from the landing page's button.
    home: useCallback(() => {
      setState((s) => ({ ...initial, day: s.day, date: s.date, archive: s.archive }));
      void load();
    }, [load]),
    openDay: useCallback(
      (date: string | null) => {
        archiveRef.current = date;
        setState((s) => ({ ...initial, day: s.day, archive: date }));
        void load();
      },
      [load],
    ),
    devReset: useCallback(
      () =>
        void guarded(async () => {
          await api.devReset();
          window.location.reload();
        }),
      [guarded],
    ),
  };
}
