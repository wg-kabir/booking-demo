import { serve } from "@hono/node-server";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.tsx";
import { readConfig } from "../../src/config.ts";
import { createEngine } from "../../src/engine/engine.ts";
import { openDatabase } from "../../src/engine/open.ts";
import { seedShop } from "../../src/engine/seed.ts";
import * as time from "../../src/time.ts";

const zone = "America/Chicago";
const now = time.instantAt("2027-03-09", 480, zone);

function shop(demo = true) {
  const db = openDatabase(":memory:");
  seedShop(db);
  const engine = createEngine(db, { now: () => now });
  const app = createApp({ engine, demo, ownerPassword: demo ? null : "not-a-real-password" });
  return { db, engine, app };
}

const details = (name: string) =>
  new URLSearchParams({
    customerName: name,
    customerEmail: `${name.toLowerCase().replaceAll(" ", ".")}@example.com`,
    bike: "Blue tourer",
    note: "",
  });

/** Browsers say which site a form came from, and the app refuses forms that don't. */
const post = (body?: URLSearchParams, origin = "http://localhost") => ({
  method: "POST",
  headers: { Origin: origin },
  ...(body ? { body } : {}),
});

const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

describe("the whole app", () => {
  it("lets exactly one of 100 simultaneous HTTP bookings have the slot", async () => {
    const { app, db, engine } = shop();
    const origin = await new Promise<string>((resolve) => {
      const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, ({ port }) =>
        resolve(`http://127.0.0.1:${port}`),
      );
      closers.push(() => server.close());
    });
    const slot = engine.freeSlots("flat", "2027-03-10")[4];
    if (!slot) throw new Error("the sample shop should be open on a Wednesday");

    const statuses = await Promise.all(
      Array.from({ length: 100 }, async (_, index) => {
        const response = await fetch(`${origin}/book/flat/${slot.startsAt}`, {
          ...post(details(`Rider ${index}`), origin),
          redirect: "manual",
        });
        await response.text();
        return response.status;
      }),
    );

    expect(statuses.filter((status) => status === 303)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(99);
    expect(db.prepare("SELECT count(*) AS n FROM bookings").get()).toEqual({ n: 1 });
  });

  it("takes a booking from the first page to the owner's diary and back out again", async () => {
    const { app, engine } = shop();
    const slot = engine.freeSlots("tune-up", "2027-03-10")[0];
    const path = `/book/tune-up/${slot?.startsAt}`;
    const booked = await app.request(path, post(details("Robin Ashdown")));
    expect(booked.status).toBe(303);
    const ticket = new URL(booked.headers.get("location") ?? "", "http://localhost").pathname;

    expect(await (await app.request("/owner/day/2027-03-10")).text()).toContain("Robin Ashdown");
    expect(engine.outbox()[0]?.body).toContain(ticket);

    const cancelled = await app.request(`${ticket}/cancel`, post());
    expect(cancelled.status).toBe(303);
    expect(await (await app.request("/owner/day/2027-03-10")).text()).not.toContain(
      "Robin Ashdown",
    );
    expect(engine.freeSlots("tune-up", "2027-03-10")[0]).toEqual(slot);
  });

  it("refuses a form sent from another site", async () => {
    const { app, engine } = shop();
    const slot = engine.freeSlots("flat", "2027-03-10")[0];
    const response = await app.request(
      `http://localhost/book/flat/${slot?.startsAt}`,
      post(details("Robin Ashdown"), "https://elsewhere.example"),
    );
    expect(response.status).toBe(403);
    expect(engine.ownerDay("2027-03-10").bookings).toEqual([]);
  });

  it("shows the race page in demo mode, and never outside it", async () => {
    const page = await shop().app.request("/proof", post());
    expect(await page.text()).toContain("50 asked. 1 got it.");
    expect((await shop(false).app.request("/proof")).status).toBe(404);
    expect((await shop(false).app.request("/proof", post())).status).toBe(404);
  });

  it("keeps the owner side shut outside demo mode", async () => {
    const response = await shop(false).app.request("/owner");
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/owner/sign-in");
  });
});

describe("starting up", () => {
  it("needs a password unless it is the demo", () => {
    expect(() => readConfig({})).toThrow("OWNER_PASSWORD");
    expect(readConfig({ DEMO: "1" }).ownerPassword).toBeNull();
    expect(readConfig({ OWNER_PASSWORD: "not-a-real-password" }).demo).toBe(false);
  });
});
