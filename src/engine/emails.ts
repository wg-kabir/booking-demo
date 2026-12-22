import type { Booking, Email, Shop } from "../contract.ts";
import { dayOf, formatDay, formatPrice, formatTime } from "../time.ts";

type Draft = Pick<Email, "to" | "subject" | "body">;

const when = ({ startsAt }: Booking, { timeZone }: Shop): string =>
  `${formatDay(dayOf(startsAt, timeZone), "full")} at ${formatTime(startsAt, timeZone)}`;

const draft = (booking: Booking, shop: Shop, subject: string, lines: string[]): Draft => ({
  to: booking.customerEmail,
  subject,
  body: [
    `Hi ${booking.customerName},`,
    ...lines,
    `${shop.name}\n${shop.address}\n${shop.phone}`,
  ].join("\n\n"),
});

export const confirmation = (booking: Booking, shop: Shop, link: string): Draft =>
  draft(booking, shop, `Booked: ${booking.serviceName}, ${when(booking, shop)}`, [
    `You're booked for ${booking.serviceName.toLowerCase()} on ${when(booking, shop)}.`,
    `Reference: ${booking.reference}\nPrice: ${formatPrice(booking.priceCents)}`,
    `Your booking, and the way to cancel it (keep this link private):\n${link}`,
    "See you then.",
  ]);

export const cancelledByCustomer = (booking: Booking, shop: Shop): Draft =>
  draft(booking, shop, `Cancelled: ${booking.serviceName}, ${when(booking, shop)}`, [
    `Your booking ${booking.reference} for ${when(booking, shop)} is cancelled, as you asked.`,
    "Come back any time.",
  ]);

export const cancelledByOwner = (booking: Booking, shop: Shop, message: string): Draft =>
  draft(booking, shop, `We had to cancel: ${booking.serviceName}, ${when(booking, shop)}`, [
    `We're sorry. We had to cancel your booking ${booking.reference} for ${when(booking, shop)}.`,
    ...(message ? [message] : []),
    "Please book another time, or give us a call.",
  ]);
