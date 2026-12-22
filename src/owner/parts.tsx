import type { Child, FC } from "hono/jsx";
import type { Booking, Day, OwnerDeps, Shop, Span } from "../contract.ts";
import { dayOf, formatDay, formatTime } from "../time.ts";
import { MessagePage, Page } from "../ui/layout.tsx";

/** Messages are picked by code, so nothing in an address is ever shown as text. */
const messages = {
  blocked: "Time blocked.",
  freed: "That time is open again.",
  gone: "That block had already been removed.",
  cancelled: "Booking cancelled. The customer has been sent an email.",
  already: "That booking was already cancelled.",
  hours: "Hours saved.",
};
export type Done = keyof typeof messages;

export const doneCode = (code: string | undefined): Done | undefined =>
  code && Object.hasOwn(messages, code) ? (code as Done) : undefined;

export const Flash: FC<{ done: Done | undefined; children?: Child }> = ({ done, children }) =>
  done ? (
    <div class="notice good o-flash" role="status">
      <p>
        <strong>{messages[done]}</strong>
      </p>
      {children}
    </div>
  ) : null;

export type Section = "today" | "week" | "hours" | "emails";

/** What every signed-in page needs to draw its frame. */
export interface Frame {
  shop: Shop;
  today: Day;
  demo: OwnerDeps["demo"];
}

export const Shell: FC<{
  frame: Frame;
  title: string;
  section?: Section;
  onPaint?: boolean;
  children?: Child;
}> = ({ frame, title, section, onPaint = false, children }) => {
  const links = [
    ["today", "/owner", "Today"],
    ["week", `/owner/week/${frame.today}`, "Week"],
    ["hours", "/owner/hours", "Hours"],
    ["emails", "/owner/emails", "Emails"],
  ] as const;
  return (
    <Page
      title={title}
      shop={frame.shop}
      demo={frame.demo}
      side="owner"
      script="owner"
      onPaint={onPaint}
      nav={
        <nav class="o-nav" aria-label="Owner">
          {links.map(([key, href, label]) => (
            <a href={href} aria-current={key === section ? "page" : undefined}>
              {label}
            </a>
          ))}
          {!frame.demo && (
            <form method="post" action="/owner/sign-out">
              <button type="submit">Sign out</button>
            </form>
          )}
        </nav>
      }
    >
      {children}
    </Page>
  );
};

export const NotFound: FC<{ frame: Frame }> = ({ frame }) => (
  <MessagePage
    title="There's no page here"
    text="The day or booking in the address doesn't exist."
    shop={frame.shop}
    demo={frame.demo}
    side="owner"
    href="/owner"
    link="Back to today"
  />
);

export const timeRange = (span: Span, timeZone: string): string =>
  `${formatTime(span.startsAt, timeZone)} to ${formatTime(span.endsAt, timeZone)}`;

export const BookingLink: FC<{ booking: Booking; timeZone: string }> = ({ booking, timeZone }) => (
  <a href={`/owner/bookings/${booking.id}`}>
    {booking.serviceName} for {booking.customerName},{" "}
    {formatDay(dayOf(booking.startsAt, timeZone), "short")}, {timeRange(booking, timeZone)}
  </a>
);

/** "Dana Whitlock, Green commuter". The bike is optional, so often it's just the name. */
export const whose = ({ customerName, bike }: Pick<Booking, "customerName" | "bike">): string =>
  [customerName, bike].filter(Boolean).join(", ");

export const jobs = (count: number): string => `${count} ${count === 1 ? "job" : "jobs"}`;
