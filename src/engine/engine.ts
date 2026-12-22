import type { DatabaseSync } from "node:sqlite";
import type {
  Booking,
  BookRequest,
  CancelResult,
  Day,
  Email,
  Engine,
  Instant,
  OpenHours,
  Service,
  Shop,
  Span,
  Weekday,
  WeekHours,
} from "../contract.ts";
import {
  dayOf,
  daysBetween,
  instantAt,
  isDay,
  QUARTER_SECONDS,
  spanOn,
  weekdayOf,
  wholeDay,
} from "../time.ts";
import * as emails from "./emails.ts";
import {
  all,
  BOOKING_COLUMNS,
  findBooking,
  get,
  hashToken,
  insertBlock,
  insertBooking,
  inTheWay,
  isHeld,
  newToken,
  run,
  transaction,
} from "./store.ts";

const SESSION_SECONDS = 12 * 60 * 60;

export function createEngine(db: DatabaseSync, options: { now?: () => number } = {}): Engine {
  const now = options.now ?? (() => Math.floor(Date.now() / 1000));

  function shop(): Shop {
    const row = get<Shop>(
      db,
      `SELECT name, time_zone AS timeZone, slot_every_minutes AS slotEveryMinutes,
         min_notice_minutes AS minNoticeMinutes, horizon_days AS horizonDays,
         cancel_notice_minutes AS cancelNoticeMinutes, phone, address FROM shop`,
    );
    if (!row) throw new Error("The database has no shop: run seedShop first");
    return { ...row };
  }

  const services = (): Service[] =>
    all<Service>(
      db,
      `SELECT id, name, blurb, minutes, price_cents AS priceCents, part
       FROM services ORDER BY position`,
    ).map((row) => ({ ...row }));

  const service = (id: string) => services().find((one) => one.id === id);

  function hours(): WeekHours {
    const week: WeekHours = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    const rows = all<OpenHours & { weekday: Weekday }>(
      db,
      `SELECT weekday, opens_minute AS opensMinute, closes_minute AS closesMinute
       FROM opening_hours ORDER BY weekday, opens_minute`,
    );
    for (const { weekday, opensMinute, closesMinute } of rows) {
      week[weekday].push({ opensMinute, closesMinute });
    }
    return week;
  }

  const today = (): Day => dayOf(now(), shop().timeZone);

  const openSpans = (day: Day): Span[] => {
    const { timeZone } = shop();
    return hours()[weekdayOf(day)].map((span) => spanOn(day, span, timeZone));
  };

  /** Every start the shop's rules allow, held or not. */
  function offered(day: Day, minutes: number): Span[] {
    const { slotEveryMinutes, minNoticeMinutes, horizonDays } = shop();
    const ahead = daysBetween(today(), day);
    if (ahead < 0 || ahead > horizonDays) return [];
    const earliest = now() + minNoticeMinutes * 60;
    const slots: Span[] = [];
    for (const open of openSpans(day)) {
      // Elapsed seconds, not wall-clock minutes, so a clock change neither skips nor repeats a slot.
      for (let at = open.startsAt; at + minutes * 60 <= open.endsAt; at += slotEveryMinutes * 60) {
        if (at >= earliest) slots.push({ startsAt: at, endsAt: at + minutes * 60 });
      }
    }
    return slots;
  }

  function isOffered(startsAt: Instant, minutes: number): boolean {
    // Keeps nonsense from a web address out of the date arithmetic, which throws on it.
    if (!Number.isSafeInteger(startsAt) || Math.abs(startsAt) > 1e11) return false;
    const day = dayOf(startsAt, shop().timeZone);
    return offered(day, minutes).some((slot) => slot.startsAt === startsAt);
  }

  function heldOn(day: Day): Span[] {
    const { startsAt, endsAt } = wholeDay(day, shop().timeZone);
    return all<Span>(
      db,
      `SELECT MIN(quarter) AS startsAt, MAX(quarter) + ${QUARTER_SECONDS} AS endsAt
       FROM held_quarters WHERE quarter >= ? AND quarter < ?
       GROUP BY booking_id, block_id ORDER BY startsAt`,
      startsAt,
      endsAt,
    ).map((row) => ({ ...row }));
  }

  function send(email: Pick<Email, "to" | "subject" | "body">): void {
    run(
      db,
      "INSERT INTO outbox (recipient, subject, body, created_at) VALUES (?, ?, ?, ?)",
      email.to,
      email.subject,
      email.body,
      now(),
    );
  }

  function cancel(
    where: "id" | "token_hash",
    value: number | string,
    by: "customer" | "owner",
    message: string,
  ): CancelResult {
    return transaction(db, (): CancelResult => {
      const found = findBooking(db, where, value);
      if (!found) return { ok: false, reason: "not_found" };
      if (found.status === "cancelled") return { ok: false, reason: "already_cancelled" };
      const lastChance = found.startsAt - shop().cancelNoticeMinutes * 60;
      if (by === "customer" && now() > lastChance) return { ok: false, reason: "too_late" };

      run(
        db,
        "UPDATE bookings SET status = 'cancelled', cancelled_by = ? WHERE id = ?",
        by,
        found.id,
      );
      send(
        by === "customer"
          ? emails.cancelledByCustomer(found, shop())
          : emails.cancelledByOwner(found, shop(), message),
      );
      return { ok: true, booking: { ...found, status: "cancelled", cancelledBy: by } };
    });
  }

  return {
    now,
    today,
    shop,
    services,
    service,
    hours,

    freeSlots(serviceId, day) {
      const wanted = service(serviceId);
      if (!wanted || !isDay(day)) return [];
      const held = heldOn(day);
      return offered(day, wanted.minutes).filter((slot) =>
        held.every((taken) => taken.endsAt <= slot.startsAt || taken.startsAt >= slot.endsAt),
      );
    },

    dayShape: (day) => ({ day, open: openSpans(day), held: heldOn(day) }),

    book(request) {
      const wanted = service(request.serviceId);
      if (!wanted) return { ok: false, reason: "unknown_service" };
      const { fields, details } = check(request);
      if (Object.keys(fields).length > 0) return { ok: false, reason: "invalid", fields };

      try {
        return transaction(db, () => {
          if (!isOffered(request.startsAt, wanted.minutes)) {
            return { ok: false, reason: "not_offered" } as const;
          }
          // No look for clashes first: the database's primary key is what decides.
          const { id, token } = insertBooking(db, {
            ...details,
            serviceId: wanted.id,
            serviceName: wanted.name,
            priceCents: wanted.priceCents,
            minutes: wanted.minutes,
            startsAt: request.startsAt,
            createdAt: now(),
          });
          const booking = findBooking(db, "id", id);
          if (!booking) throw new Error(`Booking ${id} vanished`);
          return { ok: true, booking, token } as const;
        });
      } catch (error) {
        if (isHeld(error)) return { ok: false, reason: "taken" };
        throw error;
      }
    },

    sendConfirmation(booking, token, origin) {
      send(emails.confirmation(booking, shop(), `${origin}/b/${token}`));
    },

    bookingByToken: (token) => findBooking(db, "token_hash", hashToken(token)),
    cancelByToken: (token) => cancel("token_hash", hashToken(token), "customer", ""),

    ownerDay(day) {
      const { startsAt, endsAt } = wholeDay(day, shop().timeZone);
      return { day, open: openSpans(day), ...inTheWay(db, startsAt, endsAt) };
    },

    block({ day, fromMinute, toMinute, reason }) {
      const invalid = (message: string) => ({ ok: false, reason: "invalid", message }) as const;
      if (!isDay(day)) return invalid("Pick a day.");
      if (!isQuarterOfDay(fromMinute) || !isQuarterOfDay(toMinute)) {
        return invalid("Use times on the quarter-hour.");
      }
      if (toMinute <= fromMinute) return invalid("The end has to be after the start.");
      const { timeZone } = shop();
      const startsAt = instantAt(day, fromMinute, timeZone);
      const endsAt = instantAt(day, toMinute, timeZone);
      if (endsAt <= startsAt) return invalid("The clocks skip that time on this day.");

      return transaction(db, () => {
        try {
          const id = insertBlock(db, startsAt, endsAt, reason.trim());
          return { ok: true, block: { id, reason: reason.trim(), startsAt, endsAt } } as const;
        } catch (error) {
          if (!isHeld(error)) throw error;
          return { ok: false, reason: "in_use", ...inTheWay(db, startsAt, endsAt) } as const;
        }
      });
    },

    unblock: (id) => run(db, "DELETE FROM blocks WHERE id = ?", id).changes > 0,

    setHours(weekday, wanted) {
      const invalid = (message: string) => ({ ok: false, reason: "invalid", message }) as const;
      const spans = [...wanted].sort((a, b) => a.opensMinute - b.opensMinute);
      if (![1, 2, 3, 4, 5, 6, 7].includes(weekday)) return invalid("Pick a day of the week.");
      for (const [index, { opensMinute, closesMinute }] of spans.entries()) {
        if (!isQuarterOfDay(opensMinute) || !isQuarterOfDay(closesMinute)) {
          return invalid("Use times on the quarter-hour.");
        }
        if (closesMinute <= opensMinute) return invalid("Closing has to be after opening.");
        if (opensMinute < (spans[index - 1]?.closesMinute ?? 0)) {
          return invalid("Those opening times overlap.");
        }
      }

      return transaction(db, () => {
        run(db, "DELETE FROM opening_hours WHERE weekday = ?", weekday);
        for (const { opensMinute, closesMinute } of spans) {
          run(
            db,
            "INSERT INTO opening_hours (weekday, opens_minute, closes_minute) VALUES (?, ?, ?)",
            weekday,
            opensMinute,
            closesMinute,
          );
        }
        const { timeZone } = shop();
        const outside = all<Booking>(
          db,
          `SELECT ${BOOKING_COLUMNS} FROM bookings
           WHERE status = 'booked' AND starts_at >= ? ORDER BY starts_at`,
          now(),
        )
          .filter((booking) => {
            const day = dayOf(booking.startsAt, timeZone);
            return (
              weekdayOf(day) === weekday &&
              !openSpans(day).some(
                (open) => open.startsAt <= booking.startsAt && booking.endsAt <= open.endsAt,
              )
            );
          })
          .map((row) => ({ ...row }));
        return { ok: true, outside } as const;
      });
    },

    cancelByOwner: (id, message) => cancel("id", id, "owner", message.trim()),
    booking: (id) => findBooking(db, "id", id),

    outbox: () =>
      all<Email>(
        db,
        `SELECT id, recipient AS "to", subject, body, created_at AS createdAt
         FROM outbox ORDER BY created_at DESC, id DESC`,
      ).map((row) => ({ ...row })),

    createSession() {
      const token = newToken();
      run(db, "DELETE FROM owner_sessions WHERE expires_at <= ?", now());
      run(
        db,
        "INSERT INTO owner_sessions (token_hash, expires_at) VALUES (?, ?)",
        hashToken(token),
        now() + SESSION_SECONDS,
      );
      return token;
    },

    hasSession: (token) =>
      get(
        db,
        "SELECT 1 FROM owner_sessions WHERE token_hash = ? AND expires_at > ?",
        hashToken(token),
        now(),
      ) !== undefined,

    endSession(token) {
      run(db, "DELETE FROM owner_sessions WHERE token_hash = ?", hashToken(token));
    },
  };
}

const isQuarterOfDay = (minute: number): boolean =>
  Number.isInteger(minute) && minute >= 0 && minute <= 1440 && minute % 15 === 0;

/** Trims what was typed and says what is wrong with it, field by field. */
function check(request: BookRequest) {
  const details = {
    customerName: request.customerName.trim(),
    customerEmail: request.customerEmail.trim(),
    bike: request.bike.trim(),
    // A browser sends a new line as two characters. It should count once.
    note: request.note.replace(/\r\n/g, "\n").trim(),
  };
  const fields: Partial<Record<keyof BookRequest, string>> = {};
  const { customerName, customerEmail, bike, note } = details;

  if (!customerName) fields.customerName = "Enter your name.";
  else if (customerName.length > 80) fields.customerName = "Keep your name to 80 characters.";

  if (customerEmail.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(customerEmail)) {
    fields.customerEmail = "Enter an email address, like name@example.com.";
  }
  if (bike.length > 80) fields.bike = "Keep this to 80 characters.";
  if (note.length > 500) fields.note = "Keep the note to 500 characters.";

  // These three reach an email, where a line break could start a new header or a fake paragraph.
  for (const field of ["customerName", "customerEmail", "bike"] as const) {
    if (/[\p{Cc}\u2028\u2029]/u.test(details[field])) fields[field] = "Keep this on one line.";
  }
  return { fields, details };
}
