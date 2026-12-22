import { MAX_DAILY_SCORE, type TierKey } from "@barbarillion/rules";
import type { Summary } from "./api";

const SQUARE: Record<TierKey, string> = {
  plankton: "🟩",
  schooler: "🟦",
  rare: "🟪",
  deepcut: "🟧",
  barbarillion: "🟨",
};
const MISS = "⬛";

/** G9: the score and each prompt's tier. No prompt text and no answer text. */
export function shareText(summary: Summary, link?: string): string {
  const [y, m, d] = summary.date.split("-").map(Number);
  const date = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
  const squares = summary.results.map((r) => (r.tier ? SQUARE[r.tier] : MISS)).join("");
  return `Barbarillion · ${date}\n${summary.total}/${MAX_DAILY_SCORE}\n${squares}${link ? `\n${link}` : ""}`;
}
