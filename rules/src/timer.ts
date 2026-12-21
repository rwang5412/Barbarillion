import { ACCEPT_MS, PROMPT_MS } from "./constants";

/** True when an answer received at `receivedAt` is inside the limit plus the network allowance (G3). */
export function checkTimer(sentAt: Date | number, receivedAt: Date | number): boolean {
  return Number(receivedAt) - Number(sentAt) <= ACCEPT_MS;
}

/** The deadline shown to the player: the limit without the allowance. */
export function displayDeadline(sentAt: Date | number): number {
  return Number(sentAt) + PROMPT_MS;
}
