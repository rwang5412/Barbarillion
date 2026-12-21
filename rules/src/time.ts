import { DAY_NAMES, ROLLOVER_GRACE_MS, TIME_ZONE, type DayName } from "./constants";

const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const weekdayFormat = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "long" });
const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** The Pacific calendar date of an instant, as YYYY-MM-DD (G1). */
export function playDate(now: Date): string {
  return dateFormat.format(now);
}

/** The Pacific weekday of an instant. */
export function dayName(now: Date): DayName {
  const name = weekdayFormat.format(now).toLowerCase();
  const day = DAY_NAMES.find((d) => d === name);
  if (!day) throw new Error(`Unexpected weekday: ${name}`);
  return day;
}

/** Calendar arithmetic on a YYYY-MM-DD string. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function offsetMs(instant: number): number {
  const parts: Record<string, number> = {};
  for (const p of partsFormat.formatToParts(new Date(instant))) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  const wall = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour!,
    parts.minute!,
    parts.second!,
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** The instant at which a Pacific calendar date begins. */
export function startOfPlayDate(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const wall = Date.UTC(y, m - 1, d);
  let utc = wall - offsetMs(wall);
  utc = wall - offsetMs(utc);
  return new Date(utc);
}

/** True while runs that began on the previous date may still be finishing. */
export function inRolloverGrace(now: Date): boolean {
  return now.getTime() < startOfPlayDate(playDate(now)).getTime() + ROLLOVER_GRACE_MS;
}

/** True once no run for `date` can still be open, so its counts are final. */
export function isDateClosed(date: string, now: Date): boolean {
  return now.getTime() >= startOfPlayDate(addDays(date, 1)).getTime() + ROLLOVER_GRACE_MS;
}
