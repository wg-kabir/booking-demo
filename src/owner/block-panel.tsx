import type { FC } from "hono/jsx";
import type { BlockResult, Instant, OwnerDay } from "../contract.ts";
import { clockText, instantAt, parseClock, wallMinute } from "../time.ts";
import { BookingLink, type Frame, timeRange } from "./parts.tsx";
import { held } from "./ruler.ts";

export interface BlockForm {
  from: string;
  to: string;
  reason: string;
}

export type Refusal = Extract<BlockResult, { ok: false }>;

export interface PanelProps {
  frame: Frame;
  data: OwnerDay;
  now: Instant;
  /** What was typed, or the free hour that was tapped. */
  form?: Partial<BlockForm>;
  refusal?: Refusal;
}

/** The end of an hour-long block from `from`, stopping short of whatever comes next. */
function endAfter(from: number, data: OwnerDay, timeZone: string): number {
  const start = instantAt(data.day, from, timeZone);
  const next = held(data).find((span) => span.startsAt > start);
  const nextMinute = next ? wallMinute(next.startsAt, timeZone) : 1440;
  return Math.min(from + 60, nextMinute, 1440);
}

function formDefaults({ frame, data, now, form }: PanelProps): BlockForm {
  const { timeZone } = frame.shop;
  const opens = data.open[0] ? wallMinute(data.open[0].startsAt, timeZone) : 9 * 60;
  const quarter = Math.floor(wallMinute(now, timeZone) / 15) * 15;
  const usual = data.day === frame.today ? Math.max(opens, quarter) : opens;
  const from = parseClock(form?.from ?? "") ?? usual;
  return {
    from: form?.from ?? clockText(from),
    to: form?.to ?? clockText(endAfter(from, data, timeZone)),
    reason: form?.reason ?? "",
  };
}

const Refused: FC<{ refusal: Refusal; timeZone: string }> = ({ refusal, timeZone }) => (
  <div class="notice bad" role="alert">
    {refusal.reason === "invalid" ? (
      <p>{refusal.message}</p>
    ) : (
      <>
        <p>
          <strong>That time is in use, so nothing was changed.</strong>
        </p>
        <ul class="o-list">
          {refusal.bookings.map((booking) => (
            <li>
              <BookingLink booking={booking} timeZone={timeZone} />
            </li>
          ))}
          {refusal.blocks.map((block) => (
            <li>
              Already blocked {timeRange(block, timeZone)}
              {block.reason && `: ${block.reason}`}
            </li>
          ))}
        </ul>
      </>
    )}
  </div>
);

export const BlockPanel: FC<PanelProps> = (props) => {
  const { frame, data, refusal } = props;
  const { timeZone } = frame.shop;
  const form = formDefaults(props);
  const over = data.day < frame.today;
  return (
    <div class="o-side">
      <section class="o-panel" id="block" aria-labelledby="block-title">
        <h2 id="block-title">Block time</h2>
        {refusal && <Refused refusal={refusal} timeZone={timeZone} />}
        {over ? (
          <p class="soft">This day is over, so there is nothing to block.</p>
        ) : (
          <form method="post" action="/owner/blocks#block" class="o-form">
            <input type="hidden" name="day" value={data.day} />
            <div class="o-pair">
              <p class="field">
                <label for="from">From</label>
                <input id="from" name="from" type="time" step="900" value={form.from} required />
              </p>
              <p class="field">
                <label for="to">To</label>
                <input id="to" name="to" type="time" step="900" value={form.to} required />
              </p>
            </div>
            <p class="field">
              <label for="reason">Reason</label>
              <input
                id="reason"
                name="reason"
                maxlength={120}
                value={form.reason}
                placeholder="Lunch, parts run"
              />
            </p>
            <button type="submit" class="button">
              Block this time
            </button>
            <button type="submit" class="button plain" name="rest" value="1" formnovalidate>
              Block the rest of the day
            </button>
            <p class="small soft">The rest of the day runs from the “From” time to closing.</p>
          </form>
        )}
      </section>
      {data.blocks.length > 0 && (
        <section class="o-panel" aria-labelledby="blocks-title">
          <h2 id="blocks-title">Blocked</h2>
          <ul class="o-blocks">
            {data.blocks.map((block) => (
              <li>
                <p>
                  <span class="figure">{timeRange(block, timeZone)}</span>
                  <br />
                  {block.reason || "No reason given"}
                </p>
                <form method="post" action={`/owner/blocks/${block.id}/remove`}>
                  <input type="hidden" name="day" value={data.day} />
                  <button type="submit" class="button plain little">
                    Free it
                    <span class="sr-only">, {timeRange(block, timeZone)}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
