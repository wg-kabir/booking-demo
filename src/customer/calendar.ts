import type { Booking, Instant, Shop } from "../contract.ts";

const stamp = (instant: Instant) =>
  new Date(instant * 1000).toISOString().replace(/[-:]|\.\d{3}/g, "");

const escapeText = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r\n|\r|\n/g, "\\n");

/** Lines may be 75 bytes at most, and a fold must not split a character. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  let folded = "";
  let used = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (used + size > 75) {
      folded += "\r\n ";
      used = 1;
    }
    folded += character;
    used += size;
  }
  return folded;
}

/** The private link is left out on purpose: calendars get shared. */
export function calendarFile(booking: Booking, shop: Shop): string {
  const bike = booking.bike ? ` Bike: ${booking.bike}.` : "";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Quarter Turn//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${booking.reference}-${booking.id}@quarter-turn.example`,
    `DTSTAMP:${stamp(booking.createdAt)}`,
    `DTSTART:${stamp(booking.startsAt)}`,
    `DTEND:${stamp(booking.endsAt)}`,
    `SUMMARY:${escapeText(`${booking.serviceName} at ${shop.name}`)}`,
    `LOCATION:${escapeText(shop.address)}`,
    `DESCRIPTION:${escapeText(`Reference ${booking.reference}.${bike} Shop phone: ${shop.phone}.`)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
