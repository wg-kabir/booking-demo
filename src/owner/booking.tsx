import type { FC } from "hono/jsx";
import type { Booking } from "../contract.ts";
import { dayOf, formatDay, formatMinutes, formatPrice } from "../time.ts";
import { type Done, Flash, type Frame, Shell, timeRange } from "./parts.tsx";

export const BookingPage: FC<{ frame: Frame; booking: Booking; done: Done | undefined }> = ({
  frame,
  booking,
  done,
}) => {
  const { timeZone } = frame.shop;
  const day = dayOf(booking.startsAt, timeZone);
  const cancelled = booking.status === "cancelled";
  const subject = encodeURIComponent(`Your booking ${booking.reference}`);
  const facts = [
    ["When", `${formatDay(day, "full")}, ${timeRange(booking, timeZone)}`],
    ["Length", formatMinutes(booking.minutes)],
    ["Price", formatPrice(booking.priceCents)],
    ["Customer", booking.customerName],
    ["Bike", booking.bike || "Not noted"],
    ["Note", booking.note || "None"],
    ["Reference", booking.reference],
    ["Booked on", formatDay(dayOf(booking.createdAt, timeZone), "full")],
  ];

  return (
    <Shell frame={frame} title={`${booking.serviceName}, ${booking.customerName}`} onPaint>
      <div class="o-hero">
        <div class="wrap">
          <p class="o-date">
            <a class="o-back" href={`/owner/day/${day}`}>
              <span aria-hidden="true">← </span>
              {formatDay(day, "full")}
            </a>
          </p>
          <h1>{booking.serviceName}</h1>
          {cancelled && (
            <p class="o-stamp">
              Cancelled by {booking.cancelledBy === "owner" ? "the shop" : "the customer"}
            </p>
          )}
        </div>
      </div>
      <div class="wrap o-narrow o-detail">
        <Flash done={done} />
        <dl class="o-facts">
          {facts.map(([term, value]) => (
            <div>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
          <div>
            <dt>Email</dt>
            <dd>
              <a class="o-mailto" href={`mailto:${booking.customerEmail}?subject=${subject}`}>
                {booking.customerEmail}
              </a>
            </dd>
          </div>
        </dl>
        {!cancelled && (
          <details class="o-cancel">
            <summary class="button plain">Cancel this booking</summary>
            <form method="post" action={`/owner/bookings/${booking.id}/cancel`} class="o-form">
              <p>
                The time opens up again for others to book, and {booking.customerName} gets an email
                saying the booking is cancelled. This can't be undone.
              </p>
              <p class="field">
                <label for="message">Message to include (optional)</label>
                <textarea id="message" name="message" maxlength={500} />
              </p>
              <button type="submit" class="button">
                Cancel it and send the email
              </button>
            </form>
          </details>
        )}
      </div>
    </Shell>
  );
};
