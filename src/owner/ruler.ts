import type { OwnerDay, Span } from "../contract.ts";
import { QUARTER_SECONDS, wallMinute } from "../time.ts";

const HOUR = 60 * 60;

/** Everything that holds the stand on a day. */
export const held = (day: OwnerDay): Span[] =>
  [...day.bookings, ...day.blocks].sort((a, b) => a.startsAt - b.startsAt);

/**
 * From the first whole hour to the last that covers opening hours and anything held outside them.
 * Null when there is nothing to draw.
 */
export function rulerSpan(day: OwnerDay, timeZone: string): Span | null {
  const all = [...day.open, ...held(day)];
  if (all.length === 0) return null;
  const first = Math.min(...all.map((span) => span.startsAt));
  const last = Math.max(...all.map((span) => span.endsAt));
  const past = (instant: number) => (wallMinute(instant, timeZone) % 60) * 60;
  return {
    startsAt: first - past(first),
    endsAt: past(last) ? last - past(last) + HOUR : last,
  };
}

/** Where something sits, in quarter-hours of real time, so a 23 or 25 hour day draws true. */
export const place = (span: Span, ruler: Span) => ({
  at: (span.startsAt - ruler.startsAt) / QUARTER_SECONDS,
  length: (span.endsAt - span.startsAt) / QUARTER_SECONDS,
});

export const hourMarks = (ruler: Span): number[] =>
  Array.from(
    { length: Math.ceil((ruler.endsAt - ruler.startsAt) / HOUR) },
    (_, index) => ruler.startsAt + index * HOUR,
  );

/** Open time that nothing holds, cut at each hour so every piece can be tapped on its own. */
export function freeTime(day: OwnerDay, ruler: Span): Span[] {
  const busy = held(day);
  const free: Span[] = [];
  for (const open of day.open) {
    let from = open.startsAt;
    while (from < open.endsAt) {
      const inside = busy.find((span) => span.startsAt <= from && from < span.endsAt);
      if (inside) {
        from = inside.endsAt;
        continue;
      }
      const to = Math.min(
        open.endsAt,
        ruler.startsAt + (Math.floor((from - ruler.startsAt) / HOUR) + 1) * HOUR,
        ...busy.map((span) => span.startsAt).filter((start) => start > from),
      );
      free.push({ startsAt: from, endsAt: to });
      from = to;
    }
  }
  return free;
}
