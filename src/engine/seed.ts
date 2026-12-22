import type { DatabaseSync } from "node:sqlite";
import type { Day, Engine, OpenHours, Service, Weekday } from "../contract.ts";
import { addDays, instantAt, weekdayOf } from "../time.ts";
import { findBooking, get, insertBlock, insertBooking, isHeld, run, transaction } from "./store.ts";

// id, name, blurb, minutes, price in cents, part
const SERVICES = [
  [
    "flat",
    "Flat fix",
    "New tube, tire checked for glass, both wheels pumped up.",
    30,
    1800,
    "tyre",
  ],
  [
    "brakes",
    "Brake service",
    "Pads, cables and levers set so it stops when you ask.",
    45,
    4500,
    "brakes",
  ],
  ["wheel", "Wheel truing", "Spokes tensioned until the wobble is gone.", 45, 3500, "wheel"],
  [
    "drivetrain",
    "Chain and gears",
    "Clean, lube, new chain if due, and crisp shifting.",
    60,
    6000,
    "drivetrain",
  ],
  [
    "tune-up",
    "Full tune-up",
    "Everything checked, cleaned, tightened and test ridden.",
    90,
    9500,
    "whole",
  ],
  [
    "overhaul",
    "Winter overhaul",
    "Stripped down, degreased, rebuilt with fresh cables.",
    120,
    14000,
    "whole",
  ],
] as const;

export function seedShop(db: DatabaseSync): void {
  transaction(db, () => {
    if (get(db, "SELECT 1 FROM shop")) return;
    run(
      db,
      `INSERT INTO shop VALUES
         (1, 'Quarter Turn', 'America/Chicago', 30, 60, 42, 120, '555-0142', 'Unit 3, Canal Row')`,
    );
    for (const [position, service] of SERVICES.entries()) {
      run(db, "INSERT INTO services VALUES (?, ?, ?, ?, ?, ?, ?)", ...service, position);
    }
    for (const weekday of [2, 3, 4, 5]) {
      run(db, "INSERT INTO opening_hours VALUES (?, 540, 1050)", weekday);
    }
    run(db, "INSERT INTO opening_hours VALUES (6, 600, 900)");
  });
}

const PEOPLE = [
  ["Dana Whitlock", "Green commuter", "Squeals in the wet"],
  ["Robin Castell", "Blue road bike", ""],
  ["Jules Ferrand", "Cargo bike", "Rear wheel rubs"],
  ["Theo Marsh", "Old steel tourer", ""],
  ["Nina Kowal", "Red folding bike", "Skips in low gear"],
  ["Marcus Bell", "Black hybrid", ""],
  ["Ines Duarte", "Child's bike", "Needs the saddle raised too"],
  ["Owen Pratt", "Gravel bike", ""],
  ["Clara Voss", "Yellow mixte", "Slow puncture at the back"],
  ["Leo Hartman", "Mountain bike", ""],
  ["Hazel Moreno", "", "Bought secondhand, please look it over"],
  ["Felix Grant", "Silver single speed", ""],
] as const;

// How booked each open day is, in percent, counting from today. One day is left nearly empty.
const BUSY = [70, 95, 90, 75, 100, 65, 80, 90, 55, 75];
const QUIET = 3;

export function seedDemo(db: DatabaseSync, engine: Engine): void {
  transaction(db, () => {
    if (get(db, "SELECT 1 FROM bookings")) return;
    const { timeZone, slotEveryMinutes } = engine.shop();
    const hours = engine.hours();
    const services = engine.services();
    const link = `http://localhost:${process.env.PORT ?? 4321}`;
    let count = 0;

    const add = (day: Day, minute: number, service: Service): number | undefined => {
      const [name, bike, note] = PEOPLE[count % PEOPLE.length] ?? PEOPLE[0];
      const startsAt = instantAt(day, minute, timeZone);
      try {
        const { id, token } = insertBooking(db, {
          serviceId: service.id,
          serviceName: service.name,
          priceCents: service.priceCents,
          minutes: service.minutes,
          startsAt,
          customerName: name,
          customerEmail: `${name.toLowerCase().replace(" ", ".")}@example.com`,
          bike,
          note,
          createdAt: Math.min(engine.now(), startsAt) - (1 + (count % 5)) * 86_400,
        });
        count++;
        const booking = findBooking(db, "id", id);
        if (booking && startsAt > engine.now() && count % 17 === 0) {
          engine.sendConfirmation(booking, token, link);
        }
        return id;
      } catch (error) {
        if (!isHeld(error)) throw error;
        return undefined;
      }
    };

    /** Walks the day slot by slot, booking a share of it that depends on `percent`. */
    const fill = (day: Day, open: OpenHours[], percent: number, seed: number): number[] => {
      const added: number[] = [];
      for (const { opensMinute, closesMinute } of open) {
        for (let minute = opensMinute, turn = seed; minute < closesMinute; turn++) {
          const fits = services.filter((one) => minute + one.minutes <= closesMinute);
          const service = fits[(turn * 5 + seed) % fits.length];
          // A fixed scramble in place of chance, so every run has the same shape.
          const wanted = (turn * 37 + seed * 11) % 100 < percent;
          const id = service && wanted ? add(day, minute, service) : undefined;
          if (id !== undefined) added.push(id);
          const used = id !== undefined && service ? service.minutes : slotEveryMinutes;
          minute += Math.ceil(used / slotEveryMinutes) * slotEveryMinutes;
        }
      }
      return added;
    };

    const openOn = (day: Day) => hours[weekdayOf(day) as Weekday];
    const yesterday = addDays(engine.today(), -1);
    fill(yesterday, openOn(yesterday), 80, 1);

    let openDay = 0;
    const toCancel: [number, "customer" | "owner"][] = [];
    for (let ahead = 0; ahead <= 21; ahead++) {
      const day = addDays(engine.today(), ahead);
      const open = openOn(day);
      const first = open[0];
      if (!first) continue;
      if (openDay === 1 || openDay === 6) {
        const startsAt = instantAt(day, first.opensMinute + 180, timeZone);
        try {
          insertBlock(db, startsAt, startsAt + 3600, "Parts delivery");
        } catch (error) {
          if (!isHeld(error)) throw error;
        }
      }
      if (openDay === QUIET) {
        const service = services[0];
        if (service) add(day, first.opensMinute + 120, service);
      } else {
        const added = fill(day, open, BUSY[openDay % BUSY.length] ?? 75, ahead + 2);
        const second = added[1];
        if (second !== undefined && openDay === 2) toCancel.push([second, "customer"]);
        if (second !== undefined && openDay === 5) toCancel.push([second, "owner"]);
      }
      openDay++;
    }

    for (const [id, by] of toCancel) {
      run(db, "UPDATE bookings SET status = 'cancelled', cancelled_by = ? WHERE id = ?", by, id);
    }
  });
}
