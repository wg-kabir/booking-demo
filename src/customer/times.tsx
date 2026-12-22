import type { FC } from "hono/jsx";
import type { Day, DayShape, Engine, Instant, Service, Shop, Span } from "../contract.ts";
import {
  addDays,
  daysBetween,
  formatDay,
  formatMinutes,
  formatPrice,
  formatTime,
  instantAt,
  wallMinute,
} from "../time.ts";
import { Page } from "../ui/layout.tsx";
import { lastBookableDay, nextFreeDay } from "./slots.ts";
import { telHref, zoneNote } from "./words.ts";

interface TimesProps {
  engine: Engine;
  demo: boolean;
  service: Service;
  day: Day;
}

export const Times: FC<TimesProps> = ({ engine, demo, service, day }) => {
  const shop = engine.shop();
  const slots = engine.freeSlots(service.id, day);
  const shape = engine.dayShape(day);
  return (
    <Page title={`${service.name} times`} shop={shop} demo={demo} side="customer" script="customer">
      <div class="wrap c-times">
        <header class="c-head">
          <a class="c-back" href="/">
            All repairs
          </a>
          <h1>{service.name}</h1>
          <p>
            <span class="figure">{formatMinutes(service.minutes)}</span>
            {" on the stand, "}
            <span class="figure">{formatPrice(service.priceCents)}</span>
          </p>
        </header>
        <Week engine={engine} service={service} day={day} />
        <section aria-labelledby="day">
          <h2 id="day">{formatDay(day, "full")}</h2>
          <p class="soft small c-zone">
            Times are {zoneNote(instantAt(day, 720, shop.timeZone), shop)}.
          </p>
          <div class="c-day">
            {shape.open.length > 0 && <Strip engine={engine} shape={shape} />}
            {slots.length > 0 ? (
              <Slots service={service} shop={shop} shape={shape} slots={slots} />
            ) : (
              <NothingFree
                engine={engine}
                service={service}
                day={day}
                closed={!shape.open.length}
              />
            )}
          </div>
        </section>
      </div>
    </Page>
  );
};

const Week: FC<{ engine: Engine; service: Service; day: Day }> = ({ engine, service, day }) => {
  const today = engine.today();
  const last = lastBookableDay(engine);
  const start = addDays(today, Math.floor(daysBetween(today, day) / 7) * 7);
  const days = Array.from({ length: 7 }, (_, index) => addDays(start, index)).filter(
    (each) => each <= last,
  );
  const href = (to: Day) => `/book/${service.id}?day=${to}`;
  // Turning the page lands on a day with room, if that week has one.
  const weekHref = (from: Day) => {
    const free = nextFreeDay(engine, service.id, from);
    return href(free && daysBetween(from, free) < 7 ? free : from);
  };
  const state = (each: Day) => {
    if (!engine.dayShape(each).open.length) return { kind: "closed", text: "Closed" };
    const count = engine.freeSlots(service.id, each).length;
    if (count) return { kind: "free", text: `${count} free` };
    return { kind: "full", text: each === today ? "None left" : "Full" };
  };
  return (
    <nav class="c-week" aria-label="Choose a day">
      <ol class="c-days">
        {days.map((each) => {
          const { kind, text } = state(each);
          return (
            <li>
              <a
                href={href(each)}
                data-state={kind}
                aria-current={each === day ? "date" : undefined}
              >
                <span>{formatDay(each, "weekday")}</span>
                <span class="c-date figure">{formatDay(each, "number")}</span>
                <span class="c-state">{text}</span>
              </a>
            </li>
          );
        })}
      </ol>
      <div class="c-turn">
        {start > today && <a href={weekHref(addDays(start, -7))}>Earlier week</a>}
        <span>{formatDay(day, "month")}</span>
        {addDays(start, 7) <= last && <a href={weekHref(addDays(start, 7))}>Later week</a>}
      </div>
    </nav>
  );
};

/** Where a span sits on the strip, as percentages the stylesheet can use. */
function placer(from: Instant, to: Instant) {
  const percent = (seconds: number) => ((seconds / (to - from)) * 100).toFixed(3);
  return (span: Span) =>
    `--from:${percent(span.startsAt - from)}%;--len:${percent(span.endsAt - span.startsAt)}%`;
}

const stripEnds = (shape: DayShape) => ({
  from: shape.open[0]?.startsAt ?? 0,
  to: shape.open.at(-1)?.endsAt ?? 1,
});

/** A picture of the day on the stand. The list of links below says the same thing in words. */
const Strip: FC<{ engine: Engine; shape: DayShape }> = ({ engine, shape }) => {
  const { timeZone, minNoticeMinutes } = engine.shop();
  const { from, to } = stripEnds(shape);
  const place = placer(from, to);
  const tooSoon = Math.min(to, engine.now() + minNoticeMinutes * 60);
  const firstHour = from + ((60 - (wallMinute(from, timeZone) % 60)) % 60) * 60;
  const hours = Array.from(
    { length: Math.floor((to - firstHour) / 3600) + 1 },
    (_, index) => firstHour + index * 3600,
  );
  return (
    <div class="c-strip" aria-hidden="true">
      <div class="c-bar">
        {shape.open.map((span) => (
          <span class="c-open" style={place(span)} />
        ))}
        {tooSoon > from && (
          <span class="c-gone" style={place({ startsAt: from, endsAt: tooSoon })} />
        )}
        {shape.held
          .filter((span) => span.endsAt > from && span.startsAt < to)
          .map((span) => (
            <span
              class="c-held"
              style={place({
                startsAt: Math.max(from, span.startsAt),
                endsAt: Math.min(to, span.endsAt),
              })}
            />
          ))}
      </div>
      <div class="c-marks figure">
        {hours.map((hour, index) => {
          const hour24 = Math.floor(wallMinute(hour, timeZone) / 60);
          return (
            <span style={place({ startsAt: hour, endsAt: hour })}>
              {hour24 % 12 || 12}
              {(index === 0 || hour24 === 12) && <small>{hour24 < 12 ? "am" : "pm"}</small>}
            </span>
          );
        })}
      </div>
      <p class="c-key small">
        <span class="c-swatch c-key-free">Free</span>
        <span class="c-swatch c-key-held">Taken</span>
        {tooSoon > from && <span class="c-swatch c-key-gone">Too soon to book</span>}
      </p>
    </div>
  );
};

const Slots: FC<{ service: Service; shop: Shop; shape: DayShape; slots: Span[] }> = (props) => {
  const { service, shop, shape, slots } = props;
  const { from, to } = stripEnds(shape);
  const place = placer(from, to);
  const halves = [
    ["Morning", slots.filter((slot) => wallMinute(slot.startsAt, shop.timeZone) < 720)],
    ["Afternoon", slots.filter((slot) => wallMinute(slot.startsAt, shop.timeZone) >= 720)],
  ] as const;
  return (
    <>
      {halves.map(
        ([half, list]) =>
          list.length > 0 && (
            <div class="c-half">
              <h3>{half}</h3>
              <ul class="c-slots">
                {list.map((slot) => (
                  <li>
                    <a class="c-time" href={`/book/${service.id}/${slot.startsAt}`}>
                      <span class="c-start figure">{formatTime(slot.startsAt, shop.timeZone)}</span>
                      <span class="c-until">to {formatTime(slot.endsAt, shop.timeZone)}</span>
                      {/* Positioned against the strip, so hover and focus show the job on it. */}
                      <span class="c-ghost" style={place(slot)} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ),
      )}
    </>
  );
};

const NothingFree: FC<{ engine: Engine; service: Service; day: Day; closed: boolean }> = (
  props,
) => {
  const { engine, service, day, closed } = props;
  const next = nextFreeDay(engine, service.id, addDays(day, 1));
  const { phone } = engine.shop();
  return (
    <div class="notice c-none">
      <h3>
        {closed
          ? "The shop is closed this day."
          : `No ${formatMinutes(service.minutes)} gap left on this day.`}
      </h3>
      {next ? (
        <p>
          <a class="button" href={`/book/${service.id}?day=${next}`}>
            Next free day: {formatDay(next, "short")}
          </a>
        </p>
      ) : (
        <p>
          There are no later openings to book online. Call <a href={telHref(phone)}>{phone}</a> and
          we can look together.
        </p>
      )}
    </div>
  );
};
