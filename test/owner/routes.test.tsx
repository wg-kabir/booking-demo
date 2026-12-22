import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import type { Booking, Engine } from "../../src/contract.ts";
import { ownerRoutes } from "../../src/owner/routes.tsx";
import { at, block, booking, fakeEngine } from "../fake-engine.ts";

const PASSWORD = "not-a-real-password";

function appFor(overrides: Partial<Engine> = {}, demo = true) {
  const engine = fakeEngine(overrides);
  const ownerPassword = demo ? null : PASSWORD;
  return new Hono().route("/owner", ownerRoutes({ engine, demo, ownerPassword }));
}

const form = (fields: Record<string, string>, cookie = "") => ({
  method: "POST",
  body: new URLSearchParams(fields),
  headers: { cookie },
});

/** What a reader sees: no tags, single spaces. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .replace(/ ([,.])/g, "$1");

async function read(app: Hono, path: string, init?: RequestInit) {
  const response = await app.request(path, init);
  const html = await response.text();
  return { response, html, text: textOf(html) };
}

const onDay = (bookings: Booking[], blocks = [block]): Partial<Engine> => ({
  ownerDay: (day) => ({ ...fakeEngine().ownerDay(day), bookings, blocks }),
});

describe("the day", () => {
  it("leads with what is next and how long there is", async () => {
    const { text, html, response } = await read(appFor(), "/owner");
    expect(text).toContain("Next: Brake service at 10:30 AM, Dana Whitlock, Green commuter.");
    expect(text).toContain("2 hr 30 min until it starts");
    expect(text).toContain("Parts delivery");
    expect(html).toContain('href="/owner/bookings/1"');
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("says what is on the stand, and marks now", async () => {
    const { text } = await read(appFor({ now: () => at(645) }), "/owner");
    expect(text).toContain("On the stand now: Brake service, Dana Whitlock, Green commuter.");
    expect(text).toContain("30 min left, until 11:15 AM");
    expect(text).toContain("Now 10:45 AM");
  });

  it("reads well when the customer didn't say which bike", async () => {
    const noBike = { ...booking, bike: "" };
    const { text } = await read(appFor(onDay([noBike])), "/owner");
    expect(text).toContain("Next: Brake service at 10:30 AM, Dana Whitlock.");
    expect(text).toContain("Dana Whitlock, until 11:15 AM");
  });

  it("has designed words for an empty day and a closed one", async () => {
    const empty = await read(appFor(onDay([], [])), "/owner");
    expect(empty.text).toContain("Nothing booked today. The stand is yours.");
    const closed = await read(appFor(), "/owner/day/2027-03-15");
    expect(closed.text).toContain("The shop is closed and nothing is booked.");
  });

  it("links free time to a filled-in form that stops at the next job", async () => {
    const app = appFor();
    const { html } = await read(app, "/owner");
    expect(html).toContain('href="/owner/day/2027-03-09?from=10:00#block"');
    expect(html).not.toContain("?from=10:30#block");
    const filled = await read(app, "/owner/day/2027-03-09?from=10:00");
    expect(filled.html).toMatch(/name="from"[^>]*value="10:00"/);
    expect(filled.html).toMatch(/name="to"[^>]*value="10:30"/);
  });

  it.each([
    ["2027-03-14", 92, 0],
    ["2027-11-07", 100, 2],
  ])("draws %s as %i real quarter-hours", async (day, quarters, oneAms) => {
    const wholeDay = { ...block, startsAt: at(0, day), endsAt: at(1440, day) };
    const { html, text } = await read(appFor(onDay([], [wholeDay])), `/owner/day/${day}`);
    expect(html).toContain(`--quarters:${quarters}`);
    expect(html).toContain(`--at:0;--len:${quarters}`);
    expect(text.match(/1 AM C[SD]T/g)?.length ?? 0).toBe(oneAms);
    expect(text.includes(" 2 AM ")).toBe(day === "2027-11-07");
  });

  it("jumps to a typed date, and only to a real one", async () => {
    const app = appFor();
    const good = await app.request("/owner/day?day=2027-04-01");
    expect(good.headers.get("location")).toBe("/owner/day/2027-04-01");
    expect((await app.request("/owner/day?day=https://example.com")).status).toBe(404);
  });

  it("escapes what customers typed", async () => {
    const rude = { ...booking, customerName: "<script>alert(1)</script>" };
    for (const path of ["/owner", "/owner/week/2027-03-09", "/owner/bookings/1"]) {
      const app = appFor({ ...onDay([rude]), booking: () => rude });
      const { html } = await read(app, path);
      expect(html).not.toContain("<script>alert");
      expect(html).toContain("&lt;script&gt;alert");
    }
  });
});

describe("blocking time", () => {
  const typed = { day: "2027-03-09", from: "10:00", to: "12:00", reason: "Long lunch" };

  it("names what is in the way, changes nothing and keeps what was typed", async () => {
    const blockTime = vi.fn<Engine["block"]>(() => ({
      ok: false,
      reason: "in_use",
      bookings: [booking],
      blocks: [],
    }));
    const app = appFor({ block: blockTime });
    const { response, text, html } = await read(app, "/owner/blocks", form(typed));
    expect(response.status).toBe(409);
    expect(text).toContain("nothing was changed");
    expect(text).toContain("Brake service for Dana Whitlock, Tue, Mar 9, 10:30 AM to 11:15 AM");
    expect(html).toContain('href="/owner/bookings/1"');
    expect(html).toMatch(/name="from"[^>]*value="10:00"/);
    expect(html).toContain('value="Long lunch"');
  });

  it("redirects with a fixed message once blocked", async () => {
    const blockTime = vi.fn<Engine["block"]>(() => ({ ok: true, block }));
    const app = appFor({ block: blockTime });
    const response = await app.request("/owner/blocks", form(typed));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("/owner/day/2027-03-09?done=blocked");
    expect(blockTime).toHaveBeenCalledWith({
      day: "2027-03-09",
      fromMinute: 600,
      toMinute: 720,
      reason: "Long lunch",
    });
  });

  it("takes the rest of the day up to closing", async () => {
    const blockTime = vi.fn<Engine["block"]>(() => ({ ok: true, block }));
    const app = appFor({ block: blockTime });
    await app.request("/owner/blocks", form({ ...typed, from: "14:00", to: "", rest: "1" }));
    expect(blockTime).toHaveBeenCalledWith(
      expect.objectContaining({ fromMinute: 840, toMinute: 1050 }),
    );
  });

  it("frees a block and goes back to its day", async () => {
    const unblock = vi.fn(() => true);
    const app = appFor({ unblock });
    const response = await app.request("/owner/blocks/1/remove", form({ day: "2027-03-09" }));
    expect(unblock).toHaveBeenCalledWith(1);
    expect(response.headers.get("location")).toBe("/owner/day/2027-03-09?done=freed");
  });

  it("never shows text taken from the address", async () => {
    const { text } = await read(appFor(), "/owner?done=Send+money");
    expect(text).not.toContain("Send money");
  });
});

describe("the week and a booking", () => {
  it("shows Monday to Sunday with totals", async () => {
    const { text, html } = await read(appFor(), "/owner/week/2027-03-11");
    expect(text).toContain("Mon, Mar 8 to Sun, Mar 14");
    expect(text).toContain("Jobs 1 Booked 45 min Expected $45");
    expect(html).toContain('href="/owner/day/2027-03-14"');
  });

  it("says what cancelling does before it is done, then cancels with the message", async () => {
    const cancelByOwner = vi.fn<Engine["cancelByOwner"]>(() => ({ ok: true, booking }));
    const app = appFor({ cancelByOwner });
    const page = await read(app, "/owner/bookings/1");
    expect(page.text).toContain("Dana Whitlock gets an email");
    expect(page.html).toContain("mailto:dana@example.com");
    expect(page.html).toContain('action="/owner/bookings/1/cancel"');
    const response = await app.request("/owner/bookings/1/cancel", form({ message: "Sorry" }));
    expect(cancelByOwner).toHaveBeenCalledWith(1, "Sorry");
    expect(response.headers.get("location")).toBe("/owner/bookings/1?done=cancelled");
  });

  it.each([
    "/owner/bookings/99",
    "/owner/bookings/1e0",
    "/owner/day/2027-02-30",
    "/owner/week/soon",
    "/owner/nothing",
  ])("gives %s a 404 with a way back", async (path) => {
    const { response, html } = await read(appFor(), path);
    expect(response.status).toBe(404);
    expect(html).toContain('href="/owner"');
  });
});

describe("hours and emails", () => {
  it("shows the engine's hours and saves a lunch break", async () => {
    const setHours = vi.fn<Engine["setHours"]>(() => ({ ok: true, outside: [] }));
    const app = appFor({ setHours });
    const page = await read(app, "/owner/hours");
    expect(page.html).toMatch(/id="from-6"[^>]*value="10:00"/);
    expect(page.html).toMatch(/id="to-6"[^>]*value="15:00"/);
    const fields = { open: "1", from: "09:00", to: "12:00", from2: "13:00", to2: "00:00" };
    await app.request("/owner/hours/3", form(fields));
    expect(setHours).toHaveBeenCalledWith(3, [
      { opensMinute: 540, closesMinute: 720 },
      { opensMinute: 780, closesMinute: 1440 },
    ]);
  });

  it("lists bookings left outside the new hours and says they stand", async () => {
    const late = { ...booking, startsAt: at(1080), endsAt: at(1125) };
    const app = appFor({
      booking: () => late,
      setHours: () => ({ ok: true, outside: [late] }),
    });
    const saved = await app.request("/owner/hours/2", form({ open: "" }));
    const location = saved.headers.get("location") ?? "";
    expect(location).toBe("/owner/hours?done=hours&outside=1");
    const { text, html } = await read(app, location);
    expect(text).toContain("They still stand.");
    expect(html).toContain('href="/owner/bookings/1"');
  });

  it("does not claim a booking is outside hours just because the address says so", async () => {
    const { text } = await read(appFor(), "/owner/hours?done=hours&outside=1");
    expect(text).not.toContain("They still stand.");
  });

  it("keeps what was typed when a time is missing", async () => {
    const app = appFor();
    const { response, text, html } = await read(
      app,
      "/owner/hours/2",
      form({ open: "1", from: "08:15", to: "" }),
    );
    expect(response.status).toBe(422);
    expect(text).toContain("needs both an opening and a closing time");
    expect(html).toMatch(/id="from-2"[^>]*value="08:15"/);
    expect((await app.request("/owner/hours/8", form({}))).status).toBe(404);
  });

  it("shows the emails and says none are sent", async () => {
    const { text } = await read(appFor(), "/owner/emails");
    expect(text).toContain("Nothing is really sent.");
    expect(text).toContain("See you on Tuesday.");
  });
});

describe("the door", () => {
  const pages = ["", "/day/2027-03-09", "/week/2027-03-09", "/bookings/1", "/hours", "/emails"];
  const actions = ["/blocks", "/blocks/1/remove", "/bookings/1/cancel", "/hours/1"];

  it("shuts every page and action without a session", async () => {
    const cancelByOwner = vi.fn<Engine["cancelByOwner"]>(() => ({ ok: true, booking }));
    const app = appFor({ cancelByOwner }, false);
    const responses = await Promise.all([
      ...pages.map((path) => app.request(`/owner${path}`)),
      ...actions.map((path) => app.request(`/owner${path}`, form({}, "owner_session=guess"))),
    ]);
    for (const response of responses) {
      expect(response.headers.get("location")).toBe("/owner/sign-in");
    }
    expect(cancelByOwner).not.toHaveBeenCalled();
  });

  it("signs in with a careful cookie", async () => {
    const app = appFor({}, false);
    const response = await app.request(
      "https://shop.test/owner/sign-in",
      form({ password: PASSWORD }),
    );
    expect(response.headers.get("location")).toBe("/owner");
    const cookie = response.headers.get("set-cookie") ?? "";
    for (const part of ["HttpOnly", "SameSite=Lax", "Path=/owner", "Secure"]) {
      expect(cookie).toContain(part);
    }
    const inside = await app.request("/owner", { headers: { cookie: cookie.split(";")[0] ?? "" } });
    expect(inside.status).toBe(200);
  });

  it("stops listening after 5 wrong tries, for 60 seconds", async () => {
    let now = at(480);
    const app = appFor({ now: () => now }, false);
    const attempt = async (password: string) =>
      (await app.request("/owner/sign-in", form({ password }))).status;
    for (let i = 0; i < 4; i++) expect(await attempt("wrong")).toBe(401);
    expect(await attempt("wrong")).toBe(429);
    now += 59;
    expect(await attempt(PASSWORD)).toBe(429);
    now += 1;
    expect(await attempt(PASSWORD)).toBe(303);
  });

  it("counts only wrong tries in a row", async () => {
    const app = appFor({}, false);
    const tries = ["a", "b", "c", "d", PASSWORD, "e", "f", "g", "h"];
    for (const password of tries) {
      const { status } = await app.request("/owner/sign-in", form({ password }));
      expect(status).not.toBe(429);
    }
  });

  it("ends the session on sign-out", async () => {
    const endSession = vi.fn();
    const app = appFor({ endSession }, false);
    const response = await app.request("/owner/sign-out", form({}, "owner_session=session"));
    expect(endSession).toHaveBeenCalledWith("session");
    expect(response.headers.get("location")).toBe("/owner/sign-in");
  });

  it("has no sign-in in demo mode", async () => {
    const response = await appFor().request("/owner/sign-in");
    expect(response.headers.get("location")).toBe("/owner");
  });
});
