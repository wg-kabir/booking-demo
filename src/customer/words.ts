import type { Instant, Shop } from "../contract.ts";
import { dayOf, formatDay, formatTime, zoneLabel } from "../time.ts";

/** "Chicago time (CST)". Each page that shows times says this once. */
export function zoneNote(instant: Instant, shop: Shop): string {
  const city = shop.timeZone.split("/").at(-1)?.replaceAll("_", " ");
  return `${city} time (${zoneLabel(instant, shop.timeZone)})`;
}

export const dayText = (instant: Instant, shop: Shop): string =>
  formatDay(dayOf(instant, shop.timeZone), "full");

export const timeRange = (startsAt: Instant, endsAt: Instant, shop: Shop): string =>
  `${formatTime(startsAt, shop.timeZone)} to ${formatTime(endsAt, shop.timeZone)}`;

export const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, "")}`;
