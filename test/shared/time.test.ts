import { describe, expect, it } from "vitest";
import * as time from "../../src/time.ts";

const zone = "America/Chicago";
const iso = (instant: number) => new Date(instant * 1000).toISOString();
const hours = (span: { startsAt: number; endsAt: number }) => (span.endsAt - span.startsAt) / 3600;

describe("days around a clock change", () => {
  it("are 23, 24 and 25 hours long", () => {
    expect(hours(time.wholeDay("2027-03-14", zone))).toBe(23);
    expect(hours(time.wholeDay("2027-03-15", zone))).toBe(24);
    expect(hours(time.wholeDay("2027-11-07", zone))).toBe(25);
  });

  it("keep 9:00 at 9:00 on the wall", () => {
    expect(iso(time.instantAt("2027-03-13", 540, zone))).toBe("2027-03-13T15:00:00.000Z");
    expect(iso(time.instantAt("2027-03-14", 540, zone))).toBe("2027-03-14T14:00:00.000Z");
    expect(iso(time.instantAt("2027-11-06", 540, zone))).toBe("2027-11-06T14:00:00.000Z");
    expect(iso(time.instantAt("2027-11-07", 540, zone))).toBe("2027-11-07T15:00:00.000Z");
  });

  it("move a skipped time to the moment the clocks jump", () => {
    const jump = "2027-03-14T08:00:00.000Z";
    for (const minute of [120, 135, 150, 179, 180]) {
      expect(iso(time.instantAt("2027-03-14", minute, zone))).toBe(jump);
    }
    expect(time.formatTime(Date.parse(jump) / 1000, zone)).toBe("3:00 AM");
  });

  it("say which one when a time happens twice", () => {
    const first = time.instantAt("2027-11-07", 90, zone);
    expect(time.formatTime(first, zone)).toBe("1:30 AM CDT");
    expect(time.formatTime(first + 3600, zone)).toBe("1:30 AM CST");
    expect(time.formatTime(first + 7200, zone)).toBe("2:30 AM");
  });

  it("work where the clocks move by half an hour", () => {
    expect(hours(time.wholeDay("2027-10-03", "Australia/Lord_Howe"))).toBe(23.5);
  });
});

describe("calendar arithmetic", () => {
  it("steps by days, not by 24 hours", () => {
    expect(time.addDays("2027-03-13", 1)).toBe("2027-03-14");
    expect(time.addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(time.daysBetween("2027-03-13", "2027-03-15")).toBe(2);
    expect(time.mondayOf("2027-03-14")).toBe("2027-03-08");
    expect(time.weekdayOf("2027-03-14")).toBe(7);
  });

  it("puts an instant on the shop's day, not the visitor's", () => {
    const lateEvening = Date.parse("2027-06-02T03:30:00Z") / 1000;
    expect(time.dayOf(lateEvening, zone)).toBe("2027-06-01");
    expect(time.dayOf(lateEvening, "Europe/Paris")).toBe("2027-06-02");
  });

  it("refuses days that don't exist", () => {
    expect(time.isDay("2027-02-29")).toBe(false);
    expect(time.isDay("2027-2-9")).toBe(false);
    expect(time.isDay("2027-02-28")).toBe(true);
  });
});

it("writes times, days, lengths and prices the way people do", () => {
  expect(time.formatTime(time.instantAt("2027-06-01", 570, zone), zone)).toBe("9:30 AM");
  expect(time.formatDay("2027-03-09", "full")).toBe("Tuesday, March 9");
  expect(time.zoneLabel(time.instantAt("2027-06-01", 570, zone), zone)).toBe("CDT");
  expect(time.formatMinutes(90)).toBe("1 hr 30 min");
  expect(time.formatPrice(1250)).toBe("$12.50");
  expect(time.formatPrice(130500)).toBe("$1,305");
  expect(time.parseClock("24:00")).toBeUndefined();
  expect(time.clockText(570)).toBe("09:30");
});
