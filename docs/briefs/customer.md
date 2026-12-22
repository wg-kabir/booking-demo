# Brief: customer side

Read `AGENTS.md`, `docs/definition-of-done.md`, `src/contract.ts`, `src/time.ts`,
`src/ui/base.css`, `src/ui/layout.tsx`, `src/ui/bike.tsx` and `test/fake-engine.ts`. All are
settled. If one is wrong, report it; don't work around it.

**You own** `src/customer/` and `test/customer/`. Build against `fakeEngine()`.

`src/customer/routes.tsx` exports `customerRoutes({ engine, demo }: PageDeps): Hono`. Styles go in
`customer.css` (class names start `c-`), and `customer.client.ts` may improve the page.

| Address | Page |
|---|---|
| `GET /` | What the shop does, the bike, the services |
| `GET /book/:service?day=` | Pick a day and a time |
| `GET /book/:service/:startsAt` | Your details |
| `POST /book/:service/:startsAt` | Books, then redirects (303) to the private page with `?new=1` |
| `GET /b/:token` | The repair ticket: confirmation, and later the way to cancel |
| `POST /b/:token/cancel` | Cancels, then redirects back |
| `GET /b/:token/calendar.ics` | The booking as a calendar file |

## What it should feel like

A person with a broken bike, standing up, on a phone. Two taps to see times, no account.

- **Home.** A painted panel (`--paint`) with a wide heavy headline about there being one stand and
  one bike on it at a time, and the `Bike` drawing beside it. Below, the services: name, length,
  price, a line of plain English, the whole row a link. Hovering or focusing a service lights that
  part of the bike orange. Use CSS alone: `:has()` on a shared parent and `data-part`. Not
  a grid of rounded cards; think of a price list painted on a workshop wall. Under 600 px, keep the bike
  visible but let the services start within the first screen and a half. Opening hours below.
- **Times.** The next seven days as links, with closed and full days marked in words as well as looks,
  and links to earlier and later weeks inside the horizon. Default to the first day with a free slot. Then
  the signature piece, the **stand strip**: one horizontal bar for the open day, hour marks beneath,
  held time hatched (`--hatch`), and free time in paint. Hovering or focusing a time shows
  where and how long the job sits on that bar. The strip is decoration for people who can see it;
  the times themselves are a list of links, grouped morning and afternoon. Say which time zone
  times are in, once. A day with nothing free offers the next day that has something.
- **Details.** Name, email, bike ("Green commuter" as a hint, optional), note (optional). A summary of
  what, when, how long and how much stays in view. Errors sit beside their field, are linked by
  `aria-describedby`, and an `role="alert"` summary at the top links to each. What was typed is kept.
- **Someone else got it first** (`"taken"`): status 409, said plainly at the top, typed details
  kept, and the nearest free times offered as buttons that submit the same form to a different time
  (`formaction`). Do this one well: it is the point of the app. `"not_offered"` is handled the same way.
- **The ticket.** Looks like the paper tag tied to a bike in a repair shop: punched hole, big reference,
  what, when, bike. Works in print. With `?new=1` it opens with "You're booked". Below it: add to
  calendar, a note that this address is private, and cancelling, which takes one deliberate step
  (`<details>` with a button is fine). Cancelled and too late to cancel have their own words; too late
  gives the phone number.
- `Cache-Control: no-store` and `noindex` on ticket pages. The confirmation email goes through
  `engine.sendConfirmation(booking, token, new URL(c.req.url).origin)`.

The calendar file uses UTC times, CRLF line ends, folded lines and escaped text, and doesn't include
the private link, since calendars get shared.

Plain, friendly American English. No exclamation marks. No stock phrases ("seamless", "hassle-free").

## Prove

Tests with `routes.request(...)`: the whole path from home to cancelled ticket; the taken page keeps
what was typed and offers other times; bad service, bad time, bad token; a script tag in a name is escaped;
a repeated hour shows its zone; the calendar file. Test what people see and where forms go, not class names.
