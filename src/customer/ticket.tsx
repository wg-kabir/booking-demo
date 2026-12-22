import type { FC } from "hono/jsx";
import type { Booking, Shop } from "../contract.ts";
import { formatMinutes, formatPrice } from "../time.ts";
import { Page } from "../ui/layout.tsx";
import { dayText, telHref, timeRange, zoneNote } from "./words.ts";

interface TicketProps {
  shop: Shop;
  demo: boolean;
  booking: Booking;
  token: string;
  now: number;
  justBooked: boolean;
}

export const Ticket: FC<TicketProps> = ({ shop, demo, booking, token, now, justBooked }) => {
  const cancelled = booking.status === "cancelled";
  const done = !cancelled && now >= booking.endsAt;
  const tooLate = now > booking.startsAt - shop.cancelNoticeMinutes * 60;
  const heading = cancelled
    ? "Booking cancelled"
    : done
      ? "This one is done"
      : justBooked
        ? "You’re booked"
        : "Your booking";
  const phone = <a href={telHref(shop.phone)}>{shop.phone}</a>;
  return (
    <Page title={heading} shop={shop} demo={demo} side="customer" script="customer">
      <div class="wrap c-ticket">
        <header class="c-head">
          <h1>{heading}</h1>
          {cancelled ? (
            <p>
              {booking.cancelledBy === "owner"
                ? "The shop cancelled this booking. Call us if that is a surprise: "
                : "The time is free for someone else now. To change your mind, book again or call "}
              {phone}.
            </p>
          ) : (
            justBooked && (
              <p>
                We wrote a confirmation to {booking.customerEmail}.
                {demo &&
                  " This is a demo, so nothing is sent. You can read it on the owner’s Emails page."}
              </p>
            )
          )}
        </header>

        <article class="c-tag" data-cancelled={cancelled ? "" : undefined} aria-label="Repair tag">
          <div class="c-tag-face">
            <span class="c-hole" aria-hidden="true" />
            <div class="c-ref">
              <p class="small">Reference</p>
              <p class="figure">{booking.reference}</p>
            </div>
            {cancelled && <p class="c-stamp">Cancelled</p>}
            <dl>
              <div>
                <dt>Job</dt>
                <dd>
                  {booking.serviceName}, {formatMinutes(booking.minutes)},{" "}
                  {formatPrice(booking.priceCents)}
                </dd>
              </div>
              <div>
                <dt>When</dt>
                <dd>
                  {dayText(booking.startsAt, shop)}
                  <br />
                  <span class="figure c-big">
                    {timeRange(booking.startsAt, booking.endsAt, shop)}
                  </span>
                  <br />
                  <span class="small">{zoneNote(booking.startsAt, shop)}</span>
                </dd>
              </div>
              <div>
                <dt>Bike</dt>
                <dd>{booking.bike || "Not noted"}</dd>
              </div>
              <div>
                <dt>Name</dt>
                <dd>{booking.customerName}</dd>
              </div>
              {booking.note && (
                <div>
                  <dt>Note</dt>
                  <dd>{booking.note}</dd>
                </div>
              )}
              <div>
                <dt>Where</dt>
                <dd>
                  {shop.name}, {shop.address}
                </dd>
              </div>
            </dl>
          </div>
        </article>

        <div class="c-after">
          {cancelled || done ? (
            <a class="button" href={`/book/${booking.serviceId}`}>
              Book another time
            </a>
          ) : (
            <>
              <a class="button" href={`/b/${token}/calendar.ics`}>
                Add to calendar
              </a>
              <p class="notice good">
                This page’s address is private. Anyone who has it can see and cancel this booking,
                so keep it to yourself.
              </p>
              {tooLate ? (
                <div class="c-late">
                  <h2 class="c-subhead">Need to change it?</h2>
                  <p>
                    It’s too close to your time to cancel online. Call {phone} and tell us your
                    reference.
                  </p>
                </div>
              ) : (
                <details class="c-cancel">
                  <summary>Cancel this booking</summary>
                  <form method="post" action={`/b/${token}/cancel`}>
                    <p>
                      Your time goes back on the board for someone else. You can cancel online until{" "}
                      {formatMinutes(shop.cancelNoticeMinutes)} before it starts.
                    </p>
                    <button class="button plain" type="submit">
                      Yes, cancel it
                    </button>
                  </form>
                </details>
              )}
            </>
          )}
        </div>
      </div>
    </Page>
  );
};
