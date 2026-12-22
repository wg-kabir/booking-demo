import type {
  Block,
  Booking,
  Engine,
  OpenHours,
  Service,
  Shop,
  WeekHours,
} from "../src/contract.ts";
import * as time from "../src/time.ts";

/**
 * A stand-in for the engine, so pages can be built and tested before it exists. It has canned data
 * and no rules of its own. It is Tuesday, March 9, 2027, 8:00 AM in the shop. Override any method:
 * `fakeEngine({ book: () => ({ ok: false, reason: "taken" }) })`.
 */
export const zone = "America/Chicago";
export const today = "2027-03-09";
export const at = (minute: number, day = today) => time.instantAt(day, minute, zone);

export const shop: Shop = {
  name: "Quarter Turn",
  timeZone: zone,
  slotEveryMinutes: 30,
  minNoticeMinutes: 60,
  horizonDays: 42,
  cancelNoticeMinutes: 120,
  phone: "555-0142",
  address: "Unit 3, Canal Row",
};

export const services: Service[] = [
  {
    id: "flat",
    name: "Flat fix",
    blurb: "New tube, tyre checked for glass, both wheels pumped up.",
    minutes: 30,
    priceCents: 1800,
    part: "tyre",
  },
  {
    id: "brakes",
    name: "Brake service",
    blurb: "Pads, cables and levers set so it stops when you ask.",
    minutes: 45,
    priceCents: 4500,
    part: "brakes",
  },
  {
    id: "tune-up",
    name: "Full tune-up",
    blurb: "Everything checked, cleaned, tightened and test ridden.",
    minutes: 90,
    priceCents: 9500,
    part: "whole",
  },
];

export const token = "a-private-token";

export const booking: Booking = {
  id: 1,
  reference: "QT-4K7M",
  serviceId: "brakes",
  serviceName: "Brake service",
  minutes: 45,
  priceCents: 4500,
  customerName: "Dana Whitlock",
  customerEmail: "dana@example.com",
  bike: "Green commuter",
  note: "Squeals in the wet",
  status: "booked",
  cancelledBy: null,
  createdAt: at(480),
  startsAt: at(630),
  endsAt: at(675),
};

export const block: Block = { id: 1, reason: "Parts delivery", startsAt: at(720), endsAt: at(780) };

const weekday: OpenHours[] = [{ opensMinute: 540, closesMinute: 1050 }];

export function fakeEngine(overrides: Partial<Engine> = {}): Engine {
  const hours: WeekHours = {
    1: [],
    2: weekday,
    3: weekday,
    4: weekday,
    5: weekday,
    6: [{ opensMinute: 600, closesMinute: 900 }],
    7: [],
  };
  const open = (day: string) =>
    hours[time.weekdayOf(day)].map((span) => time.spanOn(day, span, zone));
  return {
    now: () => at(480),
    today: () => today,
    shop: () => shop,
    services: () => services,
    service: (id) => services.find((service) => service.id === id),
    hours: () => hours,
    freeSlots: (id, day) => {
      const seconds = (services.find((service) => service.id === id)?.minutes ?? 0) * 60;
      return open(day).length
        ? [570, 780, 810, 900].map((minute) => ({
            startsAt: at(minute, day),
            endsAt: at(minute, day) + seconds,
          }))
        : [];
    },
    dayShape: (day) => ({
      day,
      open: open(day),
      held:
        day === today ? [booking, block].map(({ startsAt, endsAt }) => ({ startsAt, endsAt })) : [],
    }),
    book: () => ({ ok: true, booking, token }),
    sendConfirmation: () => {},
    bookingByToken: (given) => (given === token ? booking : undefined),
    cancelByToken: (given) =>
      given === token
        ? { ok: true, booking: { ...booking, status: "cancelled", cancelledBy: "customer" } }
        : { ok: false, reason: "not_found" },
    ownerDay: (day) => ({
      day,
      open: open(day),
      bookings: day === today ? [booking] : [],
      blocks: day === today ? [block] : [],
    }),
    block: () => ({ ok: true, block }),
    unblock: () => true,
    setHours: () => ({ ok: true, outside: [] }),
    cancelByOwner: () => ({
      ok: true,
      booking: { ...booking, status: "cancelled", cancelledBy: "owner" },
    }),
    booking: (id) => (id === 1 ? booking : undefined),
    outbox: () => [
      {
        id: 1,
        to: booking.customerEmail,
        subject: "Booked: Brake service",
        body: "See you on Tuesday.",
        createdAt: at(480),
      },
    ],
    createSession: () => "session",
    hasSession: (given) => given === "session",
    endSession: () => {},
    ...overrides,
  };
}
