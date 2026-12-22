import { Temporal } from "temporal-polyfill";
import type { Day, Instant, OpenHours, Span, Weekday } from "./contract.ts";

export const QUARTER_SECONDS = 15 * 60;

const at = (instant: Instant, timeZone: string) =>
  Temporal.Instant.fromEpochMilliseconds(instant * 1000).toZonedDateTimeISO(timeZone);

const seconds = (time: Temporal.ZonedDateTime): Instant =>
  Math.floor(time.epochMilliseconds / 1000);

export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  try {
    Temporal.PlainDate.from(text, { overflow: "reject" });
    return true;
  } catch {
    return false;
  }
}

export function isTimeZone(name: string): boolean {
  try {
    at(0, name);
    return true;
  } catch {
    return false;
  }
}

export const dayOf = (instant: Instant, timeZone: string): Day =>
  at(instant, timeZone).toPlainDate().toString();

export const addDays = (day: Day, days: number): Day =>
  Temporal.PlainDate.from(day).add({ days }).toString();

export const daysBetween = (from: Day, to: Day): number =>
  Temporal.PlainDate.from(from).until(to, { largestUnit: "days" }).days;

export const weekdayOf = (day: Day): Weekday => Temporal.PlainDate.from(day).dayOfWeek as Weekday;

export const mondayOf = (day: Day): Day => addDays(day, 1 - weekdayOf(day));

/** Minutes after midnight that a clock on the shop's wall shows. */
export function wallMinute(instant: Instant, timeZone: string): number {
  const time = at(instant, timeZone);
  return time.hour * 60 + time.minute;
}

/**
 * The instant a wall clock in `timeZone` shows this minute of this day.
 *
 * Twice a year that isn't a simple question. A time that is skipped when clocks go forward becomes
 * the moment they jump. A time that happens twice when they go back becomes the first of the two.
 * 1440 is midnight at the end of the day.
 */
export function instantAt(day: Day, minute: number, timeZone: string): Instant {
  const date = Temporal.PlainDate.from(day).add({ days: Math.floor(minute / 1440) });
  const inDay = minute % 1440;
  const wall = date.toPlainDateTime({ hour: Math.floor(inDay / 60), minute: inDay % 60 });
  const found = wall.toZonedDateTime(timeZone, { disambiguation: "earlier" });
  if (found.toPlainDateTime().equals(wall)) return seconds(found);
  const jump = found.getTimeZoneTransition("next");
  return seconds(jump ?? found);
}

export const spanOn = (day: Day, hours: OpenHours, timeZone: string): Span => ({
  startsAt: instantAt(day, hours.opensMinute, timeZone),
  endsAt: instantAt(day, hours.closesMinute, timeZone),
});

/** The whole day. 23 or 25 hours long when the clocks change. */
export const wholeDay = (day: Day, timeZone: string): Span =>
  spanOn(day, { opensMinute: 0, closesMinute: 1440 }, timeZone);

const formats = new Map<string, Intl.DateTimeFormat>();
function format(instant: Instant, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  const key = timeZone + JSON.stringify(options);
  let made = formats.get(key);
  if (!made) {
    made = new Intl.DateTimeFormat("en-US", { ...options, timeZone });
    formats.set(key, made);
  }
  // Intl puts a narrow no-break space before AM and PM. A plain one is easier to test and copy.
  return made.format(instant * 1000).replace(/\u202f/g, " ");
}

/** True when the wall clock shows this time twice, because clocks go back that day. */
export function isRepeated(instant: Instant, timeZone: string): boolean {
  const wall = at(instant, timeZone).toPlainDateTime();
  const first = wall.toZonedDateTime(timeZone, { disambiguation: "earlier" });
  const second = wall.toZonedDateTime(timeZone, { disambiguation: "later" });
  return first.epochMilliseconds !== second.epochMilliseconds;
}

/** "9:30 AM", or "1:30 AM CST" when that time happens twice that night. */
export const formatTime = (instant: Instant, timeZone: string): string =>
  format(instant, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    ...(isRepeated(instant, timeZone) ? { timeZoneName: "short" } : {}),
  });

/** "CST" or "CDT". */
export function zoneLabel(instant: Instant, timeZone: string): string {
  const text = format(instant, timeZone, { hour: "numeric", timeZoneName: "short" });
  return text.split(" ").at(-1) ?? timeZone;
}

/** "14:30", for <input type="time">. 1440 reads as "00:00". */
export function clockText(minute: number): string {
  const inDay = minute % 1440;
  return `${String(Math.floor(inDay / 60)).padStart(2, "0")}:${String(inDay % 60).padStart(2, "0")}`;
}

/** Minutes for "14:30", or undefined if it isn't a time. */
export function parseClock(text: string): number | undefined {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

export type DayStyle = "full" | "short" | "weekday" | "number" | "month";
const dayStyles: Record<DayStyle, Intl.DateTimeFormatOptions> = {
  full: { weekday: "long", month: "long", day: "numeric" },
  short: { weekday: "short", month: "short", day: "numeric" },
  weekday: { weekday: "short" },
  number: { day: "numeric" },
  month: { month: "long", year: "numeric" },
};

/** "Tuesday, March 9", "Tue, Mar 9", "Tue", "9" or "March 2027". */
export const formatDay = (day: Day, style: DayStyle): string =>
  format(instantAt(day, 720, "UTC"), "UTC", dayStyles[style]);

/** "45 min", "1 hr", "1 hr 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} hr` : "", rest || !hours ? `${rest} min` : ""]
    .filter(Boolean)
    .join(" ");
}

/** "$85", "$12.50" or "$1,305". */
export const formatPrice = (cents: number): string =>
  (cents / 100).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });
