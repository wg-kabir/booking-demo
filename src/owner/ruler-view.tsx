import type { FC } from "hono/jsx";
import type { Instant, OwnerDay, Span } from "../contract.ts";
import { clockText, formatTime, QUARTER_SECONDS, wallMinute } from "../time.ts";
import { type Frame, whose } from "./parts.tsx";
import { freeTime, hourMarks, place } from "./ruler.ts";

const style = (span: Span, ruler: Span) => {
  const { at, length } = place(span, ruler);
  return `--at:${at};--len:${length}`;
};

export const Ruler: FC<{ frame: Frame; data: OwnerDay; now: Instant; ruler: Span }> = ({
  frame,
  data,
  now,
  ruler,
}) => {
  const { timeZone } = frame.shop;
  const time = (instant: Instant) => formatTime(instant, timeZone);
  const items = [
    ...data.bookings.map((booking) => ({ ...booking, kind: "booking" as const })),
    ...data.blocks.map((block) => ({ ...block, kind: "block" as const })),
    ...freeTime(data, ruler).map((span) => ({ ...span, kind: "free" as const })),
  ].sort((a, b) => a.startsAt - b.startsAt);
  const quarters = (ruler.endsAt - ruler.startsAt) / QUARTER_SECONDS;
  const showNow = data.day === frame.today && now >= ruler.startsAt && now <= ruler.endsAt;

  return (
    <div class="o-ruler" style={`--quarters:${quarters}`}>
      <div aria-hidden="true">
        {hourMarks(ruler).map((hour) => (
          <span class="o-hour figure" style={`--at:${(hour - ruler.startsAt) / QUARTER_SECONDS}`}>
            {time(hour).replace(":00", "")}
          </span>
        ))}
      </div>
      <ol class="o-slots">
        {items.map((item) => {
          const short = item.endsAt - item.startsAt <= QUARTER_SECONDS;
          if (item.kind === "free") {
            const from = clockText(wallMinute(item.startsAt, timeZone));
            const over = item.endsAt <= now;
            return (
              <li class="o-slot" style={style(item, ruler)}>
                {over || data.day < frame.today ? null : (
                  <a class="o-free" href={`/owner/day/${data.day}?from=${from}#block`}>
                    <span class="o-plus" aria-hidden="true">
                      +
                    </span>
                    <span class="sr-only">Free. Block time from {time(item.startsAt)}</span>
                  </a>
                )}
              </li>
            );
          }
          const past = item.endsAt <= now ? " o-past" : "";
          const size = short ? " o-short" : "";
          return (
            <li class="o-slot" style={style(item, ruler)}>
              {item.kind === "booking" ? (
                <a class={`o-job${past}${size}`} href={`/owner/bookings/${item.id}`}>
                  <span class="o-line">
                    <span class="figure">{time(item.startsAt)}</span>{" "}
                    <strong>{item.serviceName}</strong>
                  </span>
                  <span class="o-line">{whose(item)}</span>
                  <span class="sr-only">, until {time(item.endsAt)}</span>
                </a>
              ) : (
                <div class={`o-block${past}${size}`}>
                  <p>
                    <span class="o-line">
                      <span class="figure">{time(item.startsAt)}</span> <strong>Blocked</strong>
                    </span>
                    <span class="o-line">{item.reason}</span>
                    <span class="sr-only">, until {time(item.endsAt)}</span>
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {showNow && (
        <div class="o-now" style={`--at:${(now - ruler.startsAt) / QUARTER_SECONDS}`}>
          <span class="figure">
            <span class="sr-only">Now </span>
            {time(now)}
          </span>
        </div>
      )}
    </div>
  );
};
