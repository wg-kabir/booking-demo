import type { FC } from "hono/jsx";
import type { Day, OwnerDay, Span } from "../contract.ts";
import {
  addDays,
  formatDay,
  formatMinutes,
  formatPrice,
  formatTime,
  instantAt,
  wallMinute,
} from "../time.ts";
import { type Frame, jobs, Shell } from "./parts.tsx";
import { held } from "./ruler.ts";

/** One clock range for all seven days, so that the columns line up. */
function sharedMinutes(days: OwnerDay[], timeZone: string) {
  const spans = days.flatMap((data) => [...data.open, ...held(data)]);
  if (spans.length === 0) return { from: 9 * 60, to: 17 * 60 };
  const from = Math.min(...spans.map((span) => wallMinute(span.startsAt, timeZone)));
  const to = Math.max(...spans.map((span) => wallMinute(span.endsAt, timeZone) || 1440));
  return { from: Math.floor(from / 60) * 60, to: Math.ceil(to / 60) * 60 };
}

export const WeekPage: FC<{ frame: Frame; days: OwnerDay[] }> = ({ frame, days }) => {
  const { timeZone } = frame.shop;
  const monday = days[0]?.day ?? frame.today;
  const clock = sharedMinutes(days, timeZone);
  const style = (day: Day, span: Span) => {
    const origin = instantAt(day, clock.from, timeZone);
    const total = (clock.to - clock.from) * 60;
    const share = (seconds: number) => +((seconds / total) * 100).toFixed(3);
    return `--from:${share(span.startsAt - origin)}%;--size:${share(span.endsAt - span.startsAt)}%`;
  };
  const bookings = days.flatMap((data) => data.bookings);
  const minutes = bookings.reduce((sum, booking) => sum + booking.minutes, 0);
  const money = bookings.reduce((sum, booking) => sum + booking.priceCents, 0);
  const title = `Week of ${formatDay(monday, "short")}`;

  return (
    <Shell frame={frame} title={title} section="week" onPaint>
      <div class="o-hero">
        <div class="wrap">
          <p class="o-date">
            {formatDay(monday, "short")} to {formatDay(addDays(monday, 6), "short")}
          </p>
          <h1>{bookings.length ? title : "Nothing booked this week."}</h1>
          <dl class="o-totals">
            <div>
              <dt>Jobs</dt>
              <dd class="figure">{bookings.length}</dd>
            </div>
            <div>
              <dt>Booked</dt>
              <dd class="figure">{formatMinutes(minutes)}</dd>
            </div>
            <div>
              <dt>Expected</dt>
              <dd class="figure">{formatPrice(money)}</dd>
            </div>
          </dl>
        </div>
      </div>
      <div class="wrap">
        <div class="o-bar">
          <nav aria-label="Weeks" class="o-steps">
            <a class="button plain little" href={`/owner/week/${addDays(monday, -7)}`}>
              <span aria-hidden="true">←</span>
              <span class="sr-only">Previous week</span>
            </a>
            <a class="button plain little" href={`/owner/week/${frame.today}`}>
              This week
            </a>
            <a class="button plain little" href={`/owner/week/${addDays(monday, 7)}`}>
              <span aria-hidden="true">→</span>
              <span class="sr-only">Next week</span>
            </a>
          </nav>
        </div>
        <ol class="o-week">
          {days.map((data) => {
            const shut = data.open.length === 0 && held(data).length === 0;
            return (
              <li class={data.day === frame.today ? "o-col o-today" : "o-col"}>
                <h2>
                  <a class="o-daylink" href={`/owner/day/${data.day}`}>
                    <span>{formatDay(data.day, "weekday")}</span>{" "}
                    <span class="figure">{formatDay(data.day, "number")}</span>
                    {data.day === frame.today && <span class="sr-only">, today</span>}
                  </a>
                </h2>
                <p class="o-count">
                  {shut ? "Closed" : data.bookings.length ? jobs(data.bookings.length) : "No jobs"}
                </p>
                <div class={shut ? "o-shape o-closed" : "o-shape"}>
                  {data.open.map((span) => (
                    <span class="o-open" style={style(data.day, span)} />
                  ))}
                  {data.bookings.map((booking) => (
                    <p class="o-bit o-bit-job" style={style(data.day, booking)}>
                      <span class="figure">{formatTime(booking.startsAt, timeZone)}</span>{" "}
                      <span>{booking.customerName}</span>
                    </p>
                  ))}
                  {data.blocks.map((block) => (
                    <p class="o-bit o-bit-block" style={style(data.day, block)}>
                      <span>{block.reason || "Blocked"}</span>
                    </p>
                  ))}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </Shell>
  );
};
