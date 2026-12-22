import { describe, expect, it, vi } from "vitest";
import type { Weekday } from "../../src/contract.ts";
import { seedDemo, seedShop } from "../../src/engine/seed.ts";
import { addDays, weekdayOf } from "../../src/time.ts";
import { at, mustBook, newShop, request, today } from "./helpers.ts";

// Lets one test choose what the "random" reference letters are.
const letters = vi.hoisted(() => [] as number[]);
vi.mock("node:crypto", async (original) => {
  const real = await original<typeof import("node:crypto")>();
  return { ...real, randomInt: (max: number) => letters.shift() ?? real.randomInt(max) };
});

describe("booking", () => {
  it("returns the booking and a private token that isn't stored", () => {
    const { engine, db } = newShop();
    const { booking, token } = mustBook(engine, {
      customerName: "  Dana Whitlock ",
      note: " one\r\ntwo ",
    });
    expect(booking).toMatchObject({
      reference: expect.stringMatching(/^QT-[2-9A-HJKMNP-Z]{4}$/),
      serviceName: "Flat fix",
      minutes: 30,
      priceCents: 1800,
      customerName: "Dana Whitlock",
      note: "one\ntwo",
      status: "booked",
      cancelledBy: null,
      startsAt: at(600),
      endsAt: at(630),
    });
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(JSON.stringify(db.prepare("SELECT * FROM bookings").all())).not.toContain(token);
    expect(engine.bookingByToken(token)).toEqual(booking);
    expect(engine.booking(booking.id)).toEqual(booking);
    expect(engine.bookingByToken("wrong")).toBeUndefined();
    expect(engine.outbox()).toEqual([]);
  });

  it("says which fields are wrong", () => {
    const { engine } = newShop();
    const result = engine.book(
      request({
        customerName: " ",
        customerEmail: "dana@example",
        bike: "Green\ncommuter",
        note: "x".repeat(501),
      }),
    );
    expect(result).toMatchObject({ ok: false, reason: "invalid" });
    expect(
      Object.keys(result.ok || result.reason !== "invalid" ? {} : result.fields).sort(),
    ).toEqual(["bike", "customerEmail", "customerName", "note"]);
    for (const changes of [
      { customerName: "x".repeat(81) },
      { customerName: "Dana\r\nBcc: someone@example.com" },
      { customerEmail: `${"x".repeat(250)}@example.com` },
      { bike: "x".repeat(81) },
    ]) {
      expect(engine.book(request(changes))).toMatchObject({ reason: "invalid" });
    }
  });

  it("refuses what isn't offered or is already held", () => {
    const { engine } = newShop();
    mustBook(engine);
    expect(engine.book(request())).toEqual({ ok: false, reason: "taken" });
    expect(engine.book(request({ serviceId: "nothing" }))).toEqual({
      ok: false,
      reason: "unknown_service",
    });
    for (const startsAt of [at(615), at(480), at(600, "2027-03-14"), Number.NaN, 9e15, 1.5]) {
      expect(engine.book(request({ startsAt }))).toEqual({ ok: false, reason: "not_offered" });
    }
  });

  it("tries another reference when one is used, and doesn't call that taken", () => {
    const { engine } = newShop();
    letters.push(0, 0, 0, 0);
    expect(mustBook(engine).booking.reference).toBe("QT-2222");
    letters.push(0, 0, 0, 0, 1, 1, 1, 1);
    expect(mustBook(engine, { startsAt: at(660) }).booking.reference).toBe("QT-3333");
    letters.push(...Array<number>(40).fill(0));
    expect(() => engine.book(request({ startsAt: at(720) }))).toThrow("bookings.reference");
    expect(engine.ownerDay(today).bookings).toHaveLength(2);
  });
});

describe("email and cancelling", () => {
  it("puts the private link in the confirmation", () => {
    const { engine } = newShop();
    const { booking, token } = mustBook(engine);
    engine.sendConfirmation(booking, token, "http://localhost:4321");
    const [email] = engine.outbox();
    expect(email).toMatchObject({
      to: "dana@example.com",
      subject: "Booked: Flat fix, Tuesday, March 9 at 10:00 AM",
    });
    expect(email?.body).toContain(`http://localhost:4321/b/${token}`);
    expect(email?.body).toContain(booking.reference);
  });

  it("lets a customer cancel until the notice runs out, and frees the time", () => {
    const { engine, clock } = newShop();
    const first = mustBook(engine);
    const second = mustBook(engine, { startsAt: at(720) });
    clock.now = at(480);
    expect(engine.cancelByToken(first.token)).toMatchObject({
      ok: true,
      booking: { status: "cancelled", cancelledBy: "customer" },
    });
    expect(engine.cancelByToken(first.token)).toEqual({ ok: false, reason: "already_cancelled" });
    expect(engine.cancelByToken("wrong")).toEqual({ ok: false, reason: "not_found" });
    clock.now = at(600) + 1;
    expect(engine.cancelByToken(second.token)).toEqual({ ok: false, reason: "too_late" });
    expect(engine.outbox()).toHaveLength(1);
    expect(engine.dayShape(today).held).toHaveLength(1);
    expect(engine.bookingByToken(first.token)?.status).toBe("cancelled");
  });

  it("lets the owner cancel at any time, with a message", () => {
    const { engine, clock } = newShop();
    const { booking } = mustBook(engine);
    clock.now = at(900);
    expect(engine.cancelByOwner(booking.id, " The stand broke. ")).toMatchObject({
      ok: true,
      booking: { cancelledBy: "owner" },
    });
    expect(engine.outbox()[0]?.body).toContain("\n\nThe stand broke.\n\n");
    expect(engine.cancelByOwner(booking.id, "")).toEqual({
      ok: false,
      reason: "already_cancelled",
    });
    expect(engine.cancelByOwner(999, "")).toEqual({ ok: false, reason: "not_found" });
  });
});

describe("the owner", () => {
  const block = (fromMinute: number, toMinute: number, day = today) => ({
    day,
    fromMinute,
    toMinute,
    reason: "Parts delivery",
  });

  it("is told what is in the way of a block, and nothing changes", () => {
    const { engine } = newShop();
    const { booking } = mustBook(engine, { startsAt: at(660) });
    const other = engine.block(block(720, 780));
    const result = engine.block(block(600, 750));
    expect(result).toMatchObject({
      reason: "in_use",
      bookings: [booking],
      blocks: [other.ok && other.block],
    });
    expect(engine.ownerDay(today).blocks).toHaveLength(1);
    expect(engine.dayShape(today).held).toHaveLength(2);
  });

  it("can block outside opening hours, and unblock", () => {
    const { engine } = newShop();
    const result = engine.block(block(1200, 1440));
    expect(result).toMatchObject({ ok: true, block: { startsAt: at(1200), endsAt: at(1440) } });
    const id = result.ok ? result.block.id : 0;
    expect(engine.unblock(id)).toBe(true);
    expect(engine.unblock(id)).toBe(false);
    expect(engine.dayShape(today).held).toEqual([]);
  });

  it("can't block nonsense", () => {
    const { engine } = newShop();
    for (const bad of [
      block(605, 660),
      block(660, 600),
      block(600, 600),
      block(0, 1455),
      block(120, 180, "2027-03-14"), // skipped by the clocks
      block(600, 660, "2027-02-30"),
    ]) {
      expect(engine.block(bad)).toMatchObject({ ok: false, reason: "invalid" });
    }
  });

  it("changes hours and hears which bookings now fall outside", () => {
    const { engine } = newShop();
    mustBook(engine, { startsAt: at(600) });
    const late = mustBook(engine, { startsAt: at(960) });
    mustBook(engine, { startsAt: at(960, "2027-03-10") });
    expect(engine.setHours(2, [{ opensMinute: 540, closesMinute: 720 }])).toEqual({
      ok: true,
      outside: [late.booking],
    });
    expect(engine.hours()[2]).toEqual([{ opensMinute: 540, closesMinute: 720 }]);
    expect(engine.setHours(2, [])).toMatchObject({ ok: true, outside: { length: 2 } });
    for (const bad of [
      [
        { opensMinute: 780, closesMinute: 900 },
        { opensMinute: 540, closesMinute: 795 },
      ],
      [{ opensMinute: 600, closesMinute: 600 }],
      [{ opensMinute: 601, closesMinute: 660 }],
    ]) {
      expect(engine.setHours(3, bad)).toMatchObject({ ok: false, reason: "invalid" });
    }
    expect(engine.setHours(8 as Weekday, [])).toMatchObject({ ok: false });
    expect(engine.hours()[3]).toHaveLength(1);
  });

  it("has sessions that last twelve hours", () => {
    const { engine, clock, db } = newShop();
    const session = engine.createSession();
    expect(JSON.stringify(db.prepare("SELECT * FROM owner_sessions").all())).not.toContain(session);
    expect(engine.hasSession(session)).toBe(true);
    expect(engine.hasSession("wrong")).toBe(false);
    clock.now += 12 * 3600 - 1;
    expect(engine.hasSession(session)).toBe(true);
    clock.now += 1;
    expect(engine.hasSession(session)).toBe(false);
    const next = engine.createSession();
    engine.endSession(next);
    expect(engine.hasSession(next)).toBe(false);
  });
});

describe("sample data", () => {
  const shape = (start: string) => {
    const { engine, db, clock } = newShop();
    clock.now = at(1000, start);
    seedShop(db);
    seedDemo(db, engine);
    seedDemo(db, engine);
    const days = Array.from({ length: 23 }, (_, index) => addDays(start, index - 1))
      .map((day) => engine.ownerDay(day))
      .filter((day) => day.open.length > 0)
      .map((day) => ({
        jobs: day.bookings.length,
        blocks: day.blocks.length,
        today: day.day === start,
      }));
    const cancelled = db.prepare("SELECT id FROM bookings WHERE status = 'cancelled'").all();
    return { days, cancelled: cancelled.length, emails: engine.outbox().length, engine };
  };

  it.each([0, 1, 2, 3, 4, 5, 6])("looks like a busy shop, starting %i days on", (offset) => {
    const start = addDays(today, offset);
    const { days, cancelled, emails, engine } = shape(start);
    expect(engine.services().map((service) => service.id)).toContain("tune-up");
    expect(new Set(engine.services().map((service) => service.part)).size).toBe(5);
    expect(cancelled).toBe(2);
    expect(days.reduce((sum, day) => sum + day.blocks, 0)).toBe(2);
    expect(days.filter((day) => day.jobs <= 1)).toHaveLength(1);
    expect(emails).toBeGreaterThan(0);
    expect(emails).toBeLessThan(10);
    if (![1, 7].includes(weekdayOf(start))) {
      expect(days.find((day) => day.today)?.jobs).toBeGreaterThan(2);
    }
  });

  it("is the same every run", () => {
    expect(shape(today).days).toEqual(shape(today).days);
  });
});

it("keeps held time equal to the bookings and blocks, over thousands of operations", () => {
  const { engine, db } = newShop();
  let seed = 7;
  const pick = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % below;
  };
  const services = engine.services();
  const tokens: string[] = [];
  const blocks: number[] = [];
  const seen: Record<string, number> = {};
  const tally = (what: string) => {
    seen[what] = (seen[what] ?? 0) + 1;
  };

  for (let step = 1; step <= 3000; step++) {
    const day = addDays(today, pick(8));
    const minute = 540 + pick(34) * 15;
    const kind = pick(10);
    if (kind < 5) {
      const serviceId = services[pick(services.length)]?.id ?? "flat";
      const result = engine.book(request({ serviceId, startsAt: at(minute, day) }));
      if (result.ok) tokens.push(result.token);
      tally(result.ok ? "booked" : result.reason);
    } else if (kind < 7) {
      const result = engine.cancelByToken(tokens[pick(tokens.length + 1)] ?? "none");
      tally(result.ok ? "cancelled" : result.reason);
    } else if (kind < 9) {
      const toMinute = minute + 15 * (1 + pick(8));
      const result = engine.block({ day, fromMinute: minute, toMinute, reason: "" });
      if (result.ok) blocks.push(result.block.id);
      tally(result.ok ? "blocked" : result.reason);
    } else if (engine.unblock(blocks[pick(blocks.length + 1)] ?? 0)) {
      tally("unblocked");
    }

    if (step % 100 === 0) {
      const held = db
        .prepare("SELECT quarter, booking_id, block_id FROM held_quarters ORDER BY quarter")
        .all();
      const wanted = db
        .prepare(
          `SELECT starts_at + n * 900 AS quarter, id AS booking_id, NULL AS block_id
             FROM bookings JOIN steps ON n < quarters WHERE status = 'booked'
           UNION ALL
           SELECT starts_at + n * 900, NULL, id FROM blocks JOIN steps ON n < quarters
           ORDER BY quarter`,
        )
        .all();
      // Equal lists also mean no quarter appears twice on either side.
      expect(held).toEqual(wanted);
      expect(new Set(wanted.map((row) => row.quarter)).size).toBe(wanted.length);
    }
  }
  for (const what of ["booked", "taken", "cancelled", "blocked", "in_use", "unblocked"]) {
    expect(seen[what], what).toBeGreaterThan(20);
  }
});
