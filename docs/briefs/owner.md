# Brief: owner side

Read `AGENTS.md`, `docs/definition-of-done.md`, `src/contract.ts`, `src/time.ts`,
`src/ui/base.css`, `src/ui/layout.tsx` and `test/fake-engine.ts`. All are settled. If one is
wrong, report it; don't work around it.

**You own** `src/owner/` and `test/owner/`. Build against `fakeEngine()`.

`src/owner/routes.tsx` exports `ownerRoutes({ engine, demo, ownerPassword }: OwnerDeps): Hono`. It is
mounted at `/owner`, so its own paths start at `/`, and its links at `/owner`. Styles go in `owner.css`
(class names start `o-`), and `owner.client.ts` may improve the page.

| Address | Page |
|---|---|
| `GET /owner` | Today |
| `GET /owner/day/:day` | One day |
| `GET /owner/week/:day` | The week that day is in, Monday first |
| `GET /owner/bookings/:id`, `POST .../cancel` | One booking, and cancelling it |
| `POST /owner/blocks`, `POST /owner/blocks/:id/remove` | Block time, or free it |
| `GET /owner/hours`, `POST /owner/hours/:weekday` | Opening hours |
| `GET /owner/emails` | The local stand-in for sent email |
| `GET /owner/sign-in`, `POST /owner/sign-in`, `POST /owner/sign-out` | Outside demo mode only |

## What it should feel like

The mechanic, hands dirty, looking at a phone propped on the bench: what's on the stand now, what's next,
and how long have I got? In the evening, the same person on a laptop, looking at the week.

- **Day.** Lead with a sentence worked out from the data, such as "Next: Brake service at 10:30 AM, Dana Whitlock,
  green commuter" or "On the stand now". Then the day as a vertical ruler with a mark every hour, where a
  block's height is its real length. Bookings are solid paint, blocks are hatched, and free time is
  open and is itself a link that fills in the block form for that hour. A line marks now, on today
  only. Position with CSS grid rows or a custom property for each quarter-hour, measured in real elapsed
  time from the start of the ruler, so a 23 or 25 hour day draws correctly. A 30-minute booking must fit
  its time, service and name legibly at 375 px. The ruler covers opening hours, stretched to include
  anything booked or blocked outside them. Previous day, next day, today, and a date field to jump.
- **Block time.** On the day page: from, to, reason, and a one-tap "rest of the day". If something is in
  the way, say which bookings and link to them; nothing has been changed. Keep what was typed.
- **Week.** Seven columns on a laptop. On a phone, seven stacked rows, each with that day's shape as a
  slim bar and a count; not a squashed grid. Each day links to its page. Totals for the week: jobs, hours booked,
  and money expected.
- **A booking.** Everything about it, `mailto:` for the customer. Cancelling says what will happen
  (the time opens up again, this person gets an email), takes an optional message, and is a separate
  deliberate step.
- **Hours.** Each weekday: open or closed, from, to, and an optional second span for a lunch break. After a
  save, if bookings now fall outside, list them with links and say that they still stand.
- **Emails.** Read-only, newest first, with one plain line saying nothing is really sent.
- **Sign-in.** In demo mode there is none: every page is open, and `/owner/sign-in` redirects to
  `/owner`. Otherwise every other page redirects there without a session. Compare passwords through
  `timingSafeEqual` on SHA-256 hashes. The cookie is `HttpOnly`, `SameSite=Lax`, `Path=/owner`,
  `Secure` on https. After 5 wrong tries, in a row, refuse for 60 seconds, held in memory, using
  `engine.now()`. Never redirect to an address taken from the request.
- `Cache-Control: no-store` on every owner page. Actions redirect (303) with a short message that is
  chosen from a fixed list by a code in the address, never text from the address.

Bad ids, days and weekdays give a 404 page with a way back. Plain American English. No exclamation marks.

## Prove

Tests with a Hono app that mounts the routes at `/owner`: day, week and hours show what the engine says;
blocking over a booking names it and changes nothing; cancelling; free time links to a filled-in form; a
23 and a 25 hour day draw with the right number of quarters; every page is shut without a session outside
demo mode; the lock after 5 tries, and its end; escaped names. Test what people see and where forms go,
not class names.
