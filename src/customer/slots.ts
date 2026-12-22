import type { Day, Engine, Instant, Span } from "../contract.ts";
import { addDays, dayOf } from "../time.ts";

export const lastBookableDay = (engine: Engine): Day =>
  addDays(engine.today(), engine.shop().horizonDays);

/** The first day, from `from` to the horizon, that has a free time for this service. */
export function nextFreeDay(engine: Engine, serviceId: string, from: Day): Day | undefined {
  const last = lastBookableDay(engine);
  for (let day = from; day <= last; day = addDays(day, 1)) {
    if (engine.freeSlots(serviceId, day).length) return day;
  }
  return undefined;
}

/**
 * Free times to offer in place of one that's gone: the nearest on the same day, then the earliest of
 * the days after it. Returned in calendar order, which is how people compare them.
 */
export function nearestFree(engine: Engine, serviceId: string, wanted: Instant, count = 3): Span[] {
  const wantedDay = dayOf(wanted, engine.shop().timeZone);
  const today = engine.today();
  const distance = (slot: Span) => Math.abs(slot.startsAt - wanted);
  const found: Span[] = [];
  const last = lastBookableDay(engine);
  // Days are strings, so no Math.max: a late submission may name a day that has passed.
  let day = wantedDay;
  if (day < today) day = today;
  for (; day <= last; day = addDays(day, 1)) {
    const slots = engine.freeSlots(serviceId, day).filter((slot) => slot.startsAt !== wanted);
    found.push(...slots.sort((a, b) => distance(a) - distance(b)).slice(0, count - found.length));
    if (found.length >= count) break;
  }
  return found.sort((a, b) => a.startsAt - b.startsAt);
}
