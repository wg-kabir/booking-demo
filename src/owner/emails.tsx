import type { FC } from "hono/jsx";
import type { Email } from "../contract.ts";
import { dayOf, formatDay, formatTime } from "../time.ts";
import { type Frame, Shell } from "./parts.tsx";

export const EmailsPage: FC<{ frame: Frame; emails: Email[] }> = ({ frame, emails }) => {
  const { timeZone } = frame.shop;
  return (
    <Shell frame={frame} title="Emails" section="emails">
      <div class="wrap o-page o-narrow">
        <h1>Emails</h1>
        <p class="soft">Nothing is really sent. This is what customers would have received.</p>
        {emails.length === 0 && <p class="o-shut-day">No emails yet. Bookings will write them.</p>}
        <ul class="o-mail">
          {emails.map((email) => (
            <li>
              <article>
                <h2>{email.subject}</h2>
                <p class="small soft">
                  To {email.to}, {formatDay(dayOf(email.createdAt, timeZone), "short")} at{" "}
                  {formatTime(email.createdAt, timeZone)}
                </p>
                <p class="o-body">{email.body}</p>
              </article>
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
};
