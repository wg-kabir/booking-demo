import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Booking, Day, OwnerDeps, Weekday } from "../contract.ts";
import { addDays, clockText, dayOf, isDay, mondayOf, parseClock, wallMinute } from "../time.ts";
import type { BlockForm, Refusal } from "./block-panel.tsx";
import { BookingPage } from "./booking.tsx";
import { DayPage } from "./day.tsx";
import { EmailsPage } from "./emails.tsx";
import { passwordGuard } from "./guard.ts";
import { type DayFields, HoursPage, readHours } from "./hours.tsx";
import { doneCode, type Frame, NotFound } from "./parts.tsx";
import { SignInPage } from "./sign-in.tsx";
import { WeekPage } from "./week.tsx";

const COOKIE = "owner_session";

export function ownerRoutes({ engine, demo, ownerPassword }: OwnerDeps): Hono {
  const app = new Hono();
  const check = passwordGuard(ownerPassword, engine.now);

  const frame = (): Frame => ({ shop: engine.shop(), today: engine.today(), demo });
  const notFound = (c: Context) => c.html(<NotFound frame={frame()} />, 404);
  const idFrom = (text: string) => (/^[1-9]\d{0,9}$/.test(text) ? Number(text) : undefined);

  async function formOf(c: Context) {
    const body = await c.req.parseBody();
    return (name: string): string => {
      const value = body[name];
      return typeof value === "string" ? value.trim() : "";
    };
  }

  const dayPage = (day: Day, extra: Partial<Parameters<typeof DayPage>[0]> = {}) => (
    <DayPage frame={frame()} data={engine.ownerDay(day)} now={engine.now()} {...extra} />
  );

  app.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    const open = demo || c.req.path === "/owner/sign-in";
    const session = getCookie(c, COOKIE);
    if (!open && !(session && engine.hasSession(session))) {
      return c.redirect("/owner/sign-in", 303);
    }
    await next();
  });

  app.get("/sign-in", (c) =>
    demo ? c.redirect("/owner", 303) : c.html(<SignInPage shop={engine.shop()} />),
  );

  app.post("/sign-in", async (c) => {
    if (demo) return c.redirect("/owner", 303);
    const field = await formOf(c);
    const result = check(field("password"));
    if (result !== "ok") {
      const problem =
        result === "locked"
          ? "Too many wrong tries. Wait a minute, then try again."
          : "That password isn't right.";
      return c.html(
        <SignInPage shop={engine.shop()} problem={problem} />,
        result === "locked" ? 429 : 401,
      );
    }
    setCookie(c, COOKIE, engine.createSession(), {
      httpOnly: true,
      sameSite: "Lax",
      path: "/owner",
      secure: new URL(c.req.url).protocol === "https:",
    });
    return c.redirect("/owner", 303);
  });

  app.post("/sign-out", (c) => {
    const session = getCookie(c, COOKIE);
    if (session) engine.endSession(session);
    deleteCookie(c, COOKIE, { path: "/owner" });
    return c.redirect(demo ? "/owner" : "/owner/sign-in", 303);
  });

  app.get("/", (c) => c.html(dayPage(engine.today(), { done: doneCode(c.req.query("done")) })));

  // Where the date field goes, since a form can't put its value in the path without scripts.
  app.get("/day", (c) => {
    const day = c.req.query("day") ?? "";
    return isDay(day) ? c.redirect(`/owner/day/${day}`, 303) : notFound(c);
  });

  app.get("/day/:day", (c) => {
    const day = c.req.param("day");
    if (!isDay(day)) return notFound(c);
    const from = c.req.query("from") ?? "";
    return c.html(
      dayPage(day, {
        done: doneCode(c.req.query("done")),
        ...(parseClock(from) === undefined ? {} : { form: { from } }),
      }),
    );
  });

  app.get("/week/:day", (c) => {
    const day = c.req.param("day");
    if (!isDay(day)) return notFound(c);
    const monday = mondayOf(day);
    const days = Array.from({ length: 7 }, (_, index) => engine.ownerDay(addDays(monday, index)));
    return c.html(<WeekPage frame={frame()} days={days} />);
  });

  app.get("/bookings/:id", (c) => {
    const id = idFrom(c.req.param("id"));
    const booking = id && engine.booking(id);
    if (!booking) return notFound(c);
    const done = doneCode(c.req.query("done"));
    return c.html(<BookingPage frame={frame()} booking={booking} done={done} />);
  });

  app.post("/bookings/:id/cancel", async (c) => {
    const id = idFrom(c.req.param("id"));
    if (!id) return notFound(c);
    const field = await formOf(c);
    const result = engine.cancelByOwner(id, field("message"));
    if (!result.ok && result.reason === "not_found") return notFound(c);
    return c.redirect(`/owner/bookings/${id}?done=${result.ok ? "cancelled" : "already"}`, 303);
  });

  app.post("/blocks", async (c) => {
    const field = await formOf(c);
    const day = field("day");
    if (!isDay(day)) return notFound(c);
    const form: BlockForm = { from: field("from"), to: field("to"), reason: field("reason") };
    let fromMinute = parseClock(form.from);
    let toMinute = parseClock(form.to) || (form.to === "00:00" ? 1440 : undefined);

    if (field("rest")) {
      const { timeZone } = engine.shop();
      const last = engine.ownerDay(day).open.at(-1);
      // With no time typed, "the rest" means from now, rounded down to the quarter.
      fromMinute ??= Math.floor(wallMinute(engine.now(), timeZone) / 15) * 15;
      const closes = last && dayOf(last.endsAt, timeZone) === day;
      toMinute = closes ? wallMinute(last.endsAt, timeZone) : 1440;
      if (fromMinute >= toMinute) toMinute = 1440;
      form.from = clockText(fromMinute);
      form.to = clockText(toMinute);
    }

    const refuse = (refusal: Refusal) =>
      c.html(dayPage(day, { form, refusal }), refusal.reason === "in_use" ? 409 : 422);
    if (fromMinute === undefined || toMinute === undefined) {
      return refuse({ ok: false, reason: "invalid", message: "Give both a start and an end." });
    }
    const result = engine.block({ day, fromMinute, toMinute, reason: form.reason });
    return result.ok ? c.redirect(`/owner/day/${day}?done=blocked`, 303) : refuse(result);
  });

  app.post("/blocks/:id/remove", async (c) => {
    const id = idFrom(c.req.param("id"));
    if (!id) return notFound(c);
    const field = await formOf(c);
    const done = engine.unblock(id) ? "freed" : "gone";
    const day = field("day");
    return c.redirect(`${isDay(day) ? `/owner/day/${day}` : "/owner"}?done=${done}`, 303);
  });

  /** Checked again here, so a made-up address can't claim that a booking is out of hours. */
  function isOutside(booking: Booking): boolean {
    const { open } = engine.ownerDay(dayOf(booking.startsAt, engine.shop().timeZone));
    return (
      booking.status === "booked" &&
      !open.some((span) => span.startsAt <= booking.startsAt && booking.endsAt <= span.endsAt)
    );
  }

  app.get("/hours", (c) => {
    const ids = (c.req.query("outside") ?? "").split(",");
    const outside = ids.flatMap((text) => {
      const id = idFrom(text);
      const booking = id && engine.booking(id);
      return booking && isOutside(booking) ? [booking] : [];
    });
    const done = doneCode(c.req.query("done"));
    return c.html(
      <HoursPage frame={frame()} hours={engine.hours()} done={done} outside={outside} />,
    );
  });

  app.post("/hours/:weekday", async (c) => {
    if (!/^[1-7]$/.test(c.req.param("weekday"))) return notFound(c);
    const weekday = Number(c.req.param("weekday")) as Weekday;
    const field = await formOf(c);
    const fields: DayFields = {
      open: field("open") === "1",
      from: field("from"),
      to: field("to"),
      from2: field("from2"),
      to2: field("to2"),
    };
    const refuse = (message: string) =>
      c.html(
        <HoursPage frame={frame()} hours={engine.hours()} problem={{ weekday, message, fields }} />,
        422,
      );

    const spans = readHours(fields);
    if (typeof spans === "string") return refuse(spans);
    const result = engine.setHours(weekday, spans);
    if (!result.ok) return refuse(result.message);
    const ids = result.outside.map((booking) => booking.id).join(",");
    return c.redirect(`/owner/hours?done=hours${ids && `&outside=${ids}`}`, 303);
  });

  app.get("/emails", (c) => c.html(<EmailsPage frame={frame()} emails={engine.outbox()} />));

  app.all("*", notFound);

  return app;
}
