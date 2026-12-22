import type { FC } from "hono/jsx";
import type { Booking, OpenHours, Weekday, WeekHours } from "../contract.ts";
import { clockText, parseClock } from "../time.ts";
import { BookingLink, type Done, Flash, type Frame, Shell } from "./parts.tsx";

export const weekdays = [
  [1, "Monday"],
  [2, "Tuesday"],
  [3, "Wednesday"],
  [4, "Thursday"],
  [5, "Friday"],
  [6, "Saturday"],
  [7, "Sunday"],
] as const;

/** One weekday's fields as the form holds them: two spans, the second optional. */
export interface DayFields {
  open: boolean;
  from: string;
  to: string;
  from2: string;
  to2: string;
}

const fieldsFor = (spans: OpenHours[]): DayFields => {
  const [first, second] = spans;
  return {
    open: spans.length > 0,
    from: clockText(first?.opensMinute ?? 9 * 60),
    to: clockText(first?.closesMinute ?? 17 * 60),
    from2: second ? clockText(second.opensMinute) : "",
    to2: second ? clockText(second.closesMinute) : "",
  };
};

/** The spans asked for, or a sentence saying what is missing. Order and overlap are the engine's. */
export function readHours(fields: DayFields): OpenHours[] | string {
  if (!fields.open) return [];
  const span = (from: string, to: string): OpenHours | undefined => {
    const opensMinute = parseClock(from);
    // A closing time of 00:00 means midnight at the end of the day.
    const closesMinute = parseClock(to) || (to === "00:00" ? 1440 : undefined);
    return opensMinute === undefined || closesMinute === undefined
      ? undefined
      : { opensMinute, closesMinute };
  };
  const first = span(fields.from, fields.to);
  if (!first) return "An open day needs both an opening and a closing time.";
  if (!fields.from2 && !fields.to2) return [first];
  const second = span(fields.from2, fields.to2);
  return second ? [first, second] : "Fill in both times after the break, or leave both empty.";
}

interface HoursProps {
  frame: Frame;
  hours: WeekHours;
  done?: Done | undefined;
  /** Bookings that the saved hours no longer cover. */
  outside?: Booking[];
  problem?: { weekday: Weekday; message: string; fields: DayFields };
}

export const HoursPage: FC<HoursProps> = ({ frame, hours, done, outside = [], problem }) => (
  <Shell frame={frame} title="Opening hours" section="hours">
    <div class="wrap o-page">
      <h1>Opening hours</h1>
      <p class="soft">
        Each day saves on its own. For a lunch break, add the hours after it in the second pair.
      </p>
      <Flash done={done}>
        {outside.length > 0 && (
          <>
            <p>These bookings now fall outside your hours. They still stand.</p>
            <ul class="o-list">
              {outside.map((booking) => (
                <li>
                  <BookingLink booking={booking} timeZone={frame.shop.timeZone} />
                </li>
              ))}
            </ul>
          </>
        )}
      </Flash>
      <ul class="o-hours">
        {weekdays.map(([weekday, name]) => {
          const wrong = problem?.weekday === weekday ? problem : undefined;
          const fields = wrong?.fields ?? fieldsFor(hours[weekday]);
          const time = (key: "from" | "to" | "from2" | "to2", label: string) => (
            <p class="field">
              <label for={`${key}-${weekday}`}>
                {label}
                <span class="sr-only">, {name}</span>
              </label>
              <input
                id={`${key}-${weekday}`}
                name={key}
                type="time"
                step="900"
                value={fields[key]}
              />
            </p>
          );
          return (
            <li id={`day-${weekday}`}>
              <form
                class="o-hoursform"
                method="post"
                action={`/owner/hours/${weekday}#day-${weekday}`}
              >
                <h2>{name}</h2>
                <label class="o-switch">
                  <input type="checkbox" name="open" value="1" checked={fields.open} />
                  Open<span class="sr-only"> on {name}</span>
                </label>
                <fieldset>
                  <legend class="sr-only">{name} hours</legend>
                  {time("from", "From")}
                  {time("to", "To")}
                </fieldset>
                <fieldset>
                  <legend class="sr-only">{name} after a break</legend>
                  {time("from2", "Again from")}
                  {time("to2", "Until")}
                </fieldset>
                <button type="submit" class="button plain little">
                  Save<span class="sr-only"> {name}</span>
                </button>
                {wrong && (
                  <p class="notice bad" role="alert">
                    {wrong.message}
                  </p>
                )}
              </form>
            </li>
          );
        })}
      </ul>
    </div>
  </Shell>
);
