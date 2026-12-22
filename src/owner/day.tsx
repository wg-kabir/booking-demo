import type { FC } from "hono/jsx";
import type { Instant } from "../contract.ts";
import { addDays, formatDay, formatMinutes, formatTime } from "../time.ts";
import { BlockPanel, type PanelProps } from "./block-panel.tsx";
import { type Done, Flash, jobs, Shell, whose } from "./parts.tsx";
import { rulerSpan } from "./ruler.ts";
import { Ruler } from "./ruler-view.tsx";

type DayProps = PanelProps & { done?: Done | undefined };

/** The one thing to know, then how long there is. */
function summary({ frame, data, now }: DayProps) {
  const { timeZone } = frame.shop;
  // A time never breaks across two lines in the big sentence.
  const time = (instant: Instant) => formatTime(instant, timeZone).replaceAll(" ", "\u00a0");
  const span = (to: Instant) => formatMinutes(Math.ceil((to - now) / 60));
  const count = data.bookings.length;
  const first = data.bookings[0];

  if (data.day !== frame.today) {
    const past = data.day < frame.today;
    if (!first) {
      const shut = data.open.length === 0;
      return { lead: shut ? "Closed." : past ? "Nothing was booked." : "Nothing booked yet." };
    }
    return {
      lead: past
        ? `${jobs(count)} on the stand.`
        : `${jobs(count)}, the first at ${time(first.startsAt)}.`,
    };
  }

  const current = data.bookings.find((b) => b.startsAt <= now && now < b.endsAt);
  if (current) {
    return {
      lead: `On the stand now: ${current.serviceName}, ${whose(current)}.`,
      figure: span(current.endsAt),
      after: `left, until ${time(current.endsAt)}`,
    };
  }
  const next = data.bookings.find((b) => b.startsAt > now);
  const blocked = data.blocks.find((b) => b.startsAt <= now && now < b.endsAt);
  if (blocked) {
    return {
      lead: `Blocked now: ${blocked.reason || "no reason given"}, until ${time(blocked.endsAt)}.`,
      figure: span(blocked.endsAt),
      after: next ? `left. Then ${next.serviceName} at ${time(next.startsAt)}` : "left",
    };
  }
  if (next) {
    return {
      lead: `Next: ${next.serviceName} at ${time(next.startsAt)}, ${whose(next)}.`,
      figure: span(next.startsAt),
      after: "until it starts",
    };
  }
  if (count) return { lead: `Done for today. ${jobs(count)} on the stand.` };
  if (data.open.length === 0) return { lead: "Closed today." };
  return { lead: "Nothing booked today. The stand is yours." };
}

export const DayPage: FC<DayProps> = (props) => {
  const { frame, data, done, refusal } = props;
  const { day } = data;
  const isToday = day === frame.today;
  const ruler = rulerSpan(data, frame.shop.timeZone);
  const { lead, figure, after } = summary(props);
  const date = formatDay(day, "full");

  return (
    <Shell
      frame={frame}
      title={isToday ? "Today" : date}
      {...(isToday ? { section: "today" as const } : {})}
      onPaint
    >
      <div class="o-hero" data-live={isToday && !refusal ? "" : undefined}>
        <div class="wrap">
          <p class="o-date">{isToday ? `Today, ${date}` : date}</p>
          <h1>{lead}</h1>
          {figure && (
            <p class="o-countdown">
              <strong class="figure">{figure}</strong> <span>{after}</span>
            </p>
          )}
        </div>
      </div>
      <div class="wrap">
        <div class="o-bar">
          <nav aria-label="Days" class="o-steps">
            <a class="button plain little" href={`/owner/day/${addDays(day, -1)}`}>
              <span aria-hidden="true">←</span>
              <span class="sr-only">Previous day</span>
            </a>
            <a class="button plain little" href="/owner">
              Today
            </a>
            <a class="button plain little" href={`/owner/day/${addDays(day, 1)}`}>
              <span aria-hidden="true">→</span>
              <span class="sr-only">Next day</span>
            </a>
          </nav>
          <form class="o-jump" method="get" action="/owner/day">
            <label for="jump" class="sr-only">
              Jump to date
            </label>
            <input id="jump" name="day" type="date" value={day} required />
            <button type="submit" class="button plain little">
              Go
            </button>
          </form>
        </div>
        <Flash done={done} />
        <div class="o-day">
          <section aria-label="The day">
            {ruler ? (
              <Ruler frame={frame} data={data} now={props.now} ruler={ruler} />
            ) : (
              <div class="o-shut-day">
                <h2>Shutters down</h2>
                <p>
                  The shop is closed and nothing is booked. To change that, see{" "}
                  <a href="/owner/hours">opening hours</a>.
                </p>
              </div>
            )}
          </section>
          <BlockPanel {...props} />
        </div>
      </div>
    </Shell>
  );
};
