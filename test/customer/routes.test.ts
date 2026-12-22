import { describe, expect, it, vi } from "vitest";
import type { Booking, Engine } from "../../src/contract.ts";
import { customerRoutes } from "../../src/customer/routes.tsx";
import { instantAt } from "../../src/time.ts";
import { at, booking, fakeEngine, shop, token, zone } from "../fake-engine.ts";

const app = (overrides: Partial<Engine> = {}) =>
  customerRoutes({ engine: fakeEngine(overrides), demo: false });

const form = (fields: Record<string, string>) => ({
  method: "POST",
  body: new URLSearchParams(fields),
});

const typed = {
  customerName: "Dana Whitlock",
  customerEmail: "dana@example.com",
  bike: "Green commuter",
  note: "Squeals in the wet",
};

const slotUrl = `/book/brakes/${at(570)}`;

async function read(overrides: Partial<Engine>, url: string, init?: RequestInit) {
  const response = await app(overrides).request(url, init);
  return { response, html: await response.text() };
}

describe("the whole path", () => {
  it("goes from the price list to a cancelled ticket", async () => {
    let current: Booking = booking;
    const sendConfirmation = vi.fn();
    const routes = app({
      sendConfirmation,
      bookingByToken: (given) => (given === token ? current : undefined),
      cancelByToken: () => {
        current = { ...booking, status: "cancelled", cancelledBy: "customer" };
        return { ok: true, booking: current };
      },
    });
    const get = async (url: string) => (await routes.request(url)).text();

    expect(await get("/")).toContain('href="/book/brakes"');
    expect(await get("/book/brakes")).toContain(`href="${slotUrl}"`);
    expect(await get(slotUrl)).toContain(`action="${slotUrl}"`);

    const booked = await routes.request(`http://shop.example${slotUrl}`, form(typed));
    expect(booked.status).toBe(303);
    expect(booked.headers.get("Location")).toBe(`/b/${token}?new=1`);
    expect(sendConfirmation).toHaveBeenCalledWith(booking, token, "http://shop.example");

    const ticket = await routes.request(`/b/${token}?new=1`);
    expect(ticket.headers.get("Cache-Control")).toBe("no-store");
    expect(ticket.headers.get("X-Robots-Tag")).toBe("noindex");
    const html = await ticket.text();
    expect(html).toContain("You’re booked");
    expect(html).toContain("QT-4K7M");
    expect(html).toContain(`action="/b/${token}/cancel"`);
    expect(await get(`/b/${token}`)).not.toContain("You’re booked");

    const cancelled = await routes.request(`/b/${token}/cancel`, { method: "POST" });
    expect(cancelled.status).toBe(303);
    expect(cancelled.headers.get("Location")).toBe(`/b/${token}`);
    const after = await get(`/b/${token}`);
    expect(after).toContain("Booking cancelled");
    expect(after).not.toContain("/cancel");
  });
});

describe("times", () => {
  it("lists the week, saying which days are closed or full", async () => {
    const free = fakeEngine().freeSlots;
    const { html } = await read(
      { freeSlots: (id, day) => (day === "2027-03-11" ? [] : free(id, day)) },
      "/book/brakes",
    );
    expect(html).toContain("Closed");
    expect(html).toContain("Full");
    expect(html).toContain("Morning");
    expect(html).toContain("Afternoon");
    expect(html.match(/Chicago time/g)).toHaveLength(1);
  });

  it("offers the next day with room when a day has none", async () => {
    const { html } = await read({}, "/book/brakes?day=2027-03-14");
    expect(html).toContain("closed this day");
    expect(html).toContain('href="/book/brakes?day=2027-03-16"');
  });

  it("opens on the first day with a free time", async () => {
    const free = fakeEngine().freeSlots;
    const { html } = await read(
      { freeSlots: (id, day) => (day === "2027-03-09" ? [] : free(id, day)) },
      "/book/brakes?day=not-a-day",
    );
    expect(html).toContain("Wednesday, March 10");
  });

  it("links to later weeks but not past the horizon", async () => {
    expect((await read({}, "/book/brakes")).html).toContain("Later week");
    const last = (await read({}, "/book/brakes?day=2027-04-20")).html;
    expect(last).toContain("Earlier week");
    expect(last).not.toContain("Later week");
  });

  it("names the zone on a time that happens twice", async () => {
    const day = "2027-11-07";
    const startsAt = instantAt(day, 90, zone);
    const { html } = await read(
      {
        today: () => day,
        freeSlots: () => [
          { startsAt, endsAt: startsAt + 2700 },
          { startsAt: startsAt + 3600, endsAt: startsAt + 6300 },
        ],
      },
      `/book/brakes?day=${day}`,
    );
    expect(html).toContain("1:30 AM CDT");
    expect(html).toContain("1:30 AM CST");
  });
});

describe("details", () => {
  it("keeps what was typed and ties each error to its field", async () => {
    const { response, html } = await read(
      {
        book: () => ({
          ok: false,
          reason: "invalid",
          fields: { customerEmail: "Enter an email address." },
        }),
      },
      slotUrl,
      form({ ...typed, customerEmail: "dana@" }),
    );
    expect(response.status).toBe(422);
    expect(html).toContain('role="alert"');
    expect(html).toContain('href="#customerEmail"');
    expect(html).toContain('aria-describedby="customerEmail-hint customerEmail-error"');
    expect(html).toContain('value="dana@"');
    expect(html).toContain("Squeals in the wet</textarea>");
  });

  it.each([
    ["taken", "Someone else just got that time."],
    ["not_offered", "That time isn’t offered anymore."],
  ] as const)("when the time is %s, keeps the details and offers others", async (reason, words) => {
    const { response, html } = await read(
      { book: () => ({ ok: false, reason }) },
      slotUrl,
      form(typed),
    );
    expect(response.status).toBe(409);
    expect(html).toContain(words);
    for (const value of ["Dana Whitlock", "dana@example.com", "Green commuter"]) {
      expect(html).toContain(`value="${value}"`);
    }
    expect(html).toContain("Squeals in the wet");
    // The nearest three, never the one that was just refused.
    const offered = [...html.matchAll(/formaction="\/book\/brakes\/(\d+)"/g)].map((m) =>
      Number(m[1]),
    );
    expect(offered).toEqual([at(780), at(810), at(900)]);
    expect(html).not.toContain("Book this time");
  });

  it("looks to later days when the wanted one has nothing left", async () => {
    const free = fakeEngine().freeSlots;
    const { html } = await read(
      {
        book: () => ({ ok: false, reason: "taken" }),
        freeSlots: (id, day) => (day === "2027-03-09" ? [] : free(id, day)),
      },
      slotUrl,
      form(typed),
    );
    expect(html).toContain(`formaction="/book/brakes/${at(570, "2027-03-10")}"`);
    expect(html).toContain("Wed, Mar 10");
  });

  it("escapes what people type", async () => {
    const { html } = await read(
      { book: () => ({ ok: false, reason: "taken" }) },
      slotUrl,
      form({ ...typed, customerName: '"><script>alert(1)</script>' }),
    );
    expect(html).not.toContain("<script>alert(1)");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("addresses that lead nowhere", () => {
  it.each([
    "/book/unicycle",
    "/book/unicycle/123",
    "/book/brakes/soon",
    "/book/brakes/999999999999999",
    "/b/wrong",
    "/b/wrong/calendar.ics",
  ])("%s is not found", async (url) => {
    expect((await app().request(url)).status).toBe(404);
  });

  it("says so when a real time is no longer free", async () => {
    const { response, html } = await read({}, `/book/brakes/${at(600)}`);
    expect(response.status).toBe(409);
    expect(html).toContain('href="/book/brakes?day=2027-03-09"');
  });

  it("refuses to book or cancel what isn't there", async () => {
    expect((await app().request("/book/unicycle/123", form(typed))).status).toBe(404);
    expect((await app().request("/b/wrong/cancel", { method: "POST" })).status).toBe(404);
  });
});

describe("the ticket", () => {
  it("gives the phone number when it's too late to cancel", async () => {
    const now = booking.startsAt - shop.cancelNoticeMinutes * 60 + 1;
    const { html } = await read({ now: () => now }, `/b/${token}`);
    expect(html).toContain("too close to your time");
    expect(html).toContain('href="tel:5550142"');
    expect(html).not.toContain("/cancel");
  });
});

describe("the calendar file", () => {
  const fetchFile = async (changes: Partial<Booking>) => {
    const response = await app({ bookingByToken: () => ({ ...booking, ...changes }) }).request(
      `/b/${token}/calendar.ics`,
    );
    return { response, text: await response.text() };
  };

  it("has UTC times and leaves the private link out", async () => {
    const { response, text } = await fetchFile({});
    expect(response.headers.get("Content-Type")).toContain("text/calendar");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(text).toContain("DTSTART:20270309T163000Z\r\n");
    expect(text).toContain("DTEND:20270309T171500Z\r\n");
    expect(text).not.toContain(token);
    expect(text.replaceAll("\r\n", "")).not.toContain("\n");
  });

  it("escapes text and folds long lines without splitting characters", async () => {
    const bike = `Red, fast; old\\new ${"é".repeat(60)}`;
    const { text } = await fetchFile({ bike });
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(text.replaceAll("\r\n ", "")).toContain(`Red\\, fast\\; old\\\\new ${"é".repeat(60)}`);
  });

  it("isn't offered for a cancelled booking", async () => {
    const { response } = await fetchFile({ status: "cancelled", cancelledBy: "owner" });
    expect(response.status).toBe(404);
  });
});
