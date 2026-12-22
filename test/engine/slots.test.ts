import { describe, expect, it } from "vitest";
import type { Engine } from "../../src/contract.ts";
import { formatTime } from "../../src/time.ts";
import { at, mustBook, newShop, request, today, zone } from "./helpers.ts";

const starts = (engine: Engine, day: string, service = "flat") =>
  engine.freeSlots(service, day).map((slot) => formatTime(slot.startsAt, zone));

/** A shop open on Sundays from midnight to 5, asked a few days before the clocks change. */
function nightShop(day: string, before: string) {
  const shop = newShop();
  shop.clock.now = at(480, before);
  shop.engine.setHours(7, [{ opensMinute: 0, closesMinute: 300 }]);
  return { ...shop, slots: starts(shop.engine, day) };
}

describe("free slots", () => {
  it("run from opening to the last one that fits", () => {
    const { engine } = newShop();
    const slots = starts(engine, "2027-03-16");
    expect(slots).toHaveLength(17);
    expect([slots[0], slots.at(-1)]).toEqual(["9:00 AM", "5:00 PM"]);
    expect(starts(engine, "2027-03-16", "tune-up").at(-1)).toBe("4:00 PM");
  });

  it("follow real time through the night the clocks go forward", () => {
    const { slots, engine } = nightShop("2027-03-14", today);
    expect(slots).toHaveLength(8);
    expect(slots.slice(2, 6)).toEqual(["1:00 AM", "1:30 AM", "3:00 AM", "3:30 AM"]);
    expect(starts(engine, "2027-03-13")[0]).toBe("10:00 AM");
    expect(starts(engine, "2027-03-16")[0]).toBe("9:00 AM");
  });

  it("offer the repeated hour twice, and say which is which", () => {
    const { slots, engine } = nightShop("2027-11-07", "2027-11-02");
    expect(slots).toHaveLength(12);
    expect(slots.slice(2, 6)).toEqual(["1:00 AM CDT", "1:30 AM CDT", "1:00 AM CST", "1:30 AM CST"]);
    const [first, second] = [4, 5].map((index) => engine.freeSlots("flat", "2027-11-07")[index]);
    mustBook(engine, { startsAt: first?.startsAt ?? 0 });
    mustBook(engine, { startsAt: second?.startsAt ?? 0 });
    expect(starts(engine, "2027-11-07")).toHaveLength(10);
    expect(starts(engine, "2027-11-09")[0]).toBe("9:00 AM");
  });

  it("don't run a job through the lunch break", () => {
    const { engine } = newShop();
    engine.setHours(2, [
      { opensMinute: 540, closesMinute: 720 },
      { opensMinute: 780, closesMinute: 1050 },
    ]);
    const slots = starts(engine, "2027-03-16", "tune-up");
    expect(slots.slice(3, 5)).toEqual(["10:30 AM", "1:00 PM"]);
    expect(engine.book(request({ serviceId: "tune-up", startsAt: at(690, "2027-03-16") }))).toEqual(
      {
        ok: false,
        reason: "not_offered",
      },
    );
  });

  it("need the notice, and drop times already past", () => {
    const { engine, clock } = newShop();
    clock.now = at(600);
    expect(starts(engine, today)[0]).toBe("11:00 AM");
    clock.now += 1;
    expect(starts(engine, today)[0]).toBe("11:30 AM");
    expect(starts(engine, "2027-03-06")).toEqual([]);
  });

  it("stop at the horizon", () => {
    const { engine } = newShop();
    expect(starts(engine, "2027-04-20")).not.toEqual([]); // 42 days ahead
    expect(starts(engine, "2027-04-21")).toEqual([]);
    expect(engine.book(request({ startsAt: at(600, "2027-04-21") }))).toEqual({
      ok: false,
      reason: "not_offered",
    });
  });

  it("leave room for the whole job before closing", () => {
    const { engine } = newShop();
    expect(starts(engine, "2027-03-13", "overhaul").at(-1)).toBe("1:00 PM");
    engine.setHours(6, [{ opensMinute: 600, closesMinute: 690 }]);
    expect(starts(engine, "2027-03-13", "overhaul")).toEqual([]);
  });

  it("are empty on closed days, for unknown services and for days that don't exist", () => {
    const { engine } = newShop();
    expect(starts(engine, "2027-03-14")).toEqual([]);
    expect(starts(engine, "2027-03-16", "nothing")).toEqual([]);
    expect(starts(engine, "2027-02-30")).toEqual([]);
  });

  it("leave out anything that would touch held time", () => {
    const { engine } = newShop();
    mustBook(engine, { serviceId: "brakes" }); // 10:00 to 10:45
    expect(starts(engine, today, "tune-up")[0]).toBe("11:00 AM");
    expect(starts(engine, today).slice(0, 2)).toEqual(["9:00 AM", "9:30 AM"]);
    expect(engine.dayShape(today).held).toEqual([{ startsAt: at(600), endsAt: at(645) }]);
  });
});
