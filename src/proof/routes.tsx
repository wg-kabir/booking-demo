import { Hono } from "hono";
import type { Booking, Day, Engine, Instant, Service, Span } from "../contract.ts";
import * as time from "../time.ts";
import { Page } from "../ui/layout.tsx";

const RIDERS = 50;

/** Sends a request to this same app. The server sends it over HTTP, like any customer's. */
export type Send = (path: string, form: URLSearchParams) => Promise<Response>;

type Answer = "booked" | "taken" | "failed";

interface Race {
  service: Service;
  day: Day;
  slot: Span;
  answers: Answer[];
  /** What the shop's diary says afterwards, which is what counts. */
  inDiary: Booking[];
}

/** A slot nobody has, a few days out so the demo's busy days stay as they are. */
function findSlot(engine: Engine, service: Service): { day: Day; slot: Span } | undefined {
  for (let ahead = 2; ahead < engine.shop().horizonDays; ahead++) {
    const day = time.addDays(engine.today(), ahead);
    const slots = engine.freeSlots(service.id, day);
    const slot = slots[Math.floor(slots.length / 2)];
    if (slot) return { day, slot };
  }
  return undefined;
}

async function sendRider(send: Send, service: Service, startsAt: Instant, rider: number) {
  const form = new URLSearchParams({
    customerName: `Rider ${rider}`,
    customerEmail: `rider${rider}@example.com`,
    bike: "",
    note: "",
  });
  const response = await send(`/book/${service.id}/${startsAt}`, form);
  if (response.status === 303) return "booked";
  return response.status === 409 ? "taken" : "failed";
}

async function race(engine: Engine, send: Send): Promise<Race | undefined> {
  const service = engine.services()[0];
  const found = service && findSlot(engine, service);
  if (!found) return undefined;

  // Leave in a shuffled order, so the winner isn't always the first number on the page.
  const riders = Array.from({ length: RIDERS }, (_, index) => ({ index, turn: Math.random() }));
  riders.sort((a, b) => a.turn - b.turn);
  const answers: Answer[] = Array(RIDERS).fill("failed");
  await Promise.all(
    riders.map(async ({ index }) => {
      answers[index] = await sendRider(send, service, found.slot.startsAt, index + 1);
    }),
  );
  const inDiary = engine
    .ownerDay(found.day)
    .bookings.filter(
      ({ startsAt, endsAt }) => startsAt < found.slot.endsAt && endsAt > found.slot.startsAt,
    );
  return { service, ...found, answers, inDiary };
}

const words: Record<Answer, string> = { booked: "Booked", taken: "Taken", failed: "Error" };

export function proofRoutes({ engine, send }: { engine: Engine; send: Send }): Hono {
  const routes = new Hono();

  const page = (result?: Race) => {
    const shop = engine.shop();
    const count = (answer: Answer) => result?.answers.filter((each) => each === answer).length ?? 0;
    return (
      <Page title="Try to double-book it" shop={shop} demo side="proof" onPaint>
        <section class="p-top">
          <div class="wrap">
            {result ? (
              <h1 role="status">
                {RIDERS} asked. {count("booked")} got it.
              </h1>
            ) : (
              <h1>{RIDERS} riders, one slot, the same moment.</h1>
            )}
            <p class="p-lead">
              {result
                ? `Everyone wanted ${time.formatDay(result.day, "full")} at ${time.formatTime(result.slot.startsAt, shop.timeZone)} for a ${result.service.name.toLowerCase()}. The database gave it to one of them and turned the rest away.`
                : "This button sends fifty bookings for the same time, all at once, through the same form your customers would use. See how many get in."}
            </p>
            <form method="post" action="/proof">
              <button class="button" type="submit">
                {result ? "Send fifty more" : "Send fifty bookings"}
              </button>
            </form>
          </div>
        </section>
        <section class="wrap p-result" aria-label="Riders">
          <ol class="p-riders">
            {Array.from({ length: RIDERS }, (_, index) => {
              const answer = result?.answers[index];
              return (
                <li class={answer ? `p-${answer}` : "p-waiting"} style={`--n:${index}`}>
                  <span class="figure">{index + 1}</span>
                  <span class="small">{answer ? words[answer] : "Ready"}</span>
                </li>
              );
            })}
          </ol>
          {result && (
            <dl class="p-count">
              <div>
                <dt>Told they were booked</dt>
                <dd class="figure">{count("booked")}</dd>
              </div>
              <div>
                <dt>Told it was taken</dt>
                <dd class="figure">{count("taken")}</dd>
              </div>
              <div>
                <dt>In the shop's diary at that time</dt>
                <dd class="figure">{result.inDiary.length}</dd>
              </div>
              {count("failed") > 0 && (
                <div>
                  <dt>Failed for another reason</dt>
                  <dd class="figure">{count("failed")}</dd>
                </div>
              )}
              <p>
                <a href={`/owner/day/${result.day}`}>
                  See {result.inDiary[0]?.customerName ?? "that day"} in the owner's diary
                </a>
              </p>
            </dl>
          )}
          <div class="p-why">
            <h2>Why it holds</h2>
            <p>
              The stand's time is kept in quarter-hours, and the database has room for one booking
              in each. The app doesn't look first and then book, because two people can look at the
              same moment. It asks for the time, and the database says yes once.
            </p>
            <p>
              The project's tests go further: separate programs race for one slot, and a control run
              with the rule taken out shows the same race double-booking.
            </p>
          </div>
        </section>
      </Page>
    );
  };

  routes.get("/", (c) => c.html(page()));
  routes.post("/", async (c) => {
    const result = await race(engine, send);
    return c.html(page(result));
  });
  return routes;
}
