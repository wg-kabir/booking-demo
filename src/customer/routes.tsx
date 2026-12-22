import { type Context, Hono } from "hono";
import type { PageDeps, Service, Span } from "../contract.ts";
import { dayOf, isDay } from "../time.ts";
import { MessagePage } from "../ui/layout.tsx";
import { calendarFile } from "./calendar.ts";
import { blank, Details, type Typed } from "./details.tsx";
import { Home } from "./home.tsx";
import { lastBookableDay, nearestFree, nextFreeDay } from "./slots.ts";
import { Ticket } from "./ticket.tsx";
import { Times } from "./times.tsx";

export function customerRoutes({ engine, demo }: PageDeps): Hono {
  const routes = new Hono();

  const message = (
    c: Context,
    status: 404 | 409,
    title: string,
    text: string,
    href = "/",
    link = "See repairs and times",
  ) =>
    c.html(
      <MessagePage
        title={title}
        text={text}
        href={href}
        link={link}
        shop={engine.shop()}
        demo={demo}
        side="customer"
      />,
      status,
    );

  const noService = (c: Context) =>
    message(c, 404, "We don’t do that one", "That repair isn’t on the price list.");

  const noBooking = (c: Context) =>
    message(
      c,
      404,
      "We can’t find that booking",
      `Check that you have the whole link, or call the shop on ${engine.shop().phone}.`,
    );

  /** The service and start time named in the address, if both make sense. */
  const wanted = (c: Context): { service: Service; slot: Span } | undefined => {
    const service = engine.service(c.req.param("service") ?? "");
    const text = c.req.param("startsAt") ?? "";
    // Eleven digits is thousands of years ahead, and keeps date arithmetic in range.
    if (!service || !/^\d{1,11}$/.test(text)) return undefined;
    const startsAt = Number(text);
    return { service, slot: { startsAt, endsAt: startsAt + service.minutes * 60 } };
  };

  // Booking pages can hold someone's name or a private link: never cache or index them.
  routes.use("/b/*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("X-Robots-Tag", "noindex");
  });

  routes.get("/", (c) =>
    c.html(
      <Home shop={engine.shop()} demo={demo} services={engine.services()} hours={engine.hours()} />,
    ),
  );

  routes.get("/book/:service", (c) => {
    const service = engine.service(c.req.param("service"));
    if (!service) return noService(c);
    const today = engine.today();
    const asked = c.req.query("day") ?? "";
    const day =
      isDay(asked) && asked >= today && asked <= lastBookableDay(engine)
        ? asked
        : (nextFreeDay(engine, service.id, today) ?? today);
    return c.html(<Times engine={engine} demo={demo} service={service} day={day} />);
  });

  routes.get("/book/:service/:startsAt", (c) => {
    const found = wanted(c);
    if (!found) return message(c, 404, "There’s no such time", "Part of the link may be wrong.");
    const { service, slot } = found;
    const day = dayOf(slot.startsAt, engine.shop().timeZone);
    if (!engine.freeSlots(service.id, day).some((free) => free.startsAt === slot.startsAt)) {
      return message(
        c,
        409,
        "That time isn’t free",
        "It may have just been booked, or it is too soon or too far ahead.",
        `/book/${service.id}?day=${day}`,
        "See free times",
      );
    }
    return c.html(
      <Details shop={engine.shop()} demo={demo} service={service} slot={slot} typed={blank} />,
    );
  });

  routes.post("/book/:service/:startsAt", async (c) => {
    const found = wanted(c);
    if (!found) return message(c, 404, "There’s no such time", "Part of the link may be wrong.");
    const { service, slot } = found;
    const body = await c.req.parseBody();
    const field = (name: keyof Typed) => {
      const value = body[name];
      return typeof value === "string" ? value : "";
    };
    const typed: Typed = {
      customerName: field("customerName"),
      customerEmail: field("customerEmail"),
      bike: field("bike"),
      note: field("note"),
    };
    const result = engine.book({ serviceId: service.id, startsAt: slot.startsAt, ...typed });
    if (result.ok) {
      engine.sendConfirmation(result.booking, result.token, new URL(c.req.url).origin);
      return c.redirect(`/b/${result.token}?new=1`, 303);
    }
    if (result.reason === "unknown_service") return noService(c);

    c.header("Cache-Control", "no-store");
    const props = { shop: engine.shop(), demo, service, slot, typed };
    if (result.reason === "invalid") {
      return c.html(<Details {...props} errors={result.fields} />, 422);
    }
    const others = nearestFree(engine, service.id, slot.startsAt);
    return c.html(<Details {...props} lost={{ reason: result.reason, others }} />, 409);
  });

  routes.get("/b/:token", (c) => {
    const token = c.req.param("token");
    const booking = engine.bookingByToken(token);
    if (!booking) return noBooking(c);
    return c.html(
      <Ticket
        shop={engine.shop()}
        demo={demo}
        booking={booking}
        token={token}
        now={engine.now()}
        justBooked={c.req.query("new") === "1"}
      />,
    );
  });

  routes.post("/b/:token/cancel", (c) => {
    const token = c.req.param("token");
    const result = engine.cancelByToken(token);
    if (!result.ok && result.reason === "not_found") return noBooking(c);
    // Too late and already cancelled need no page of their own: the ticket says which it is.
    return c.redirect(`/b/${encodeURIComponent(token)}`, 303);
  });

  routes.get("/b/:token/calendar.ics", (c) => {
    const booking = engine.bookingByToken(c.req.param("token"));
    // A cancelled job must not end up in anyone's calendar.
    if (!booking || booking.status === "cancelled") return noBooking(c);
    return c.body(calendarFile(booking, engine.shop()), 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="quarter-turn-${booking.reference}.ics"`,
    });
  });

  return routes;
}
