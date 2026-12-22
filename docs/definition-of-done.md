# Definition of done

Written before the first line of code, and ticked by the lead at the end. A part is done when every line that applies to it is true,
and "it looks right" doesn't count as evidence for any of them.

## The promise
- [x] Many separate processes booking one slot at the same moment: exactly one succeeds.
- [x] The same is true for overlapping slots that start at different times.
- [x] The same is true over HTTP, against the running app.
- [x] A row written straight into the database, bypassing the app, is refused too.
- [x] A control test removes the database rule and shows the same race then double-books. A test
      that can't fail proves nothing.

## Time
- [x] The day clocks go forward, the day they go back, and an ordinary day all give the right slots.
- [x] A 9:00 opening is 9:00 on the wall on both sides of a clock change.
- [x] A repeated hour shows which one it is.
- [x] Results don't depend on the time zone of the machine.

## Customer side
- [x] Choose a service, see free times, book, see a confirmation, cancel from the private link.
- [x] If someone else takes the slot first, the page says so, keeps what was typed, and offers other times.
- [x] The private link can't be guessed, and the database doesn't store it.

## Owner side
- [x] See a day and a week, block time, set opening hours, cancel a booking.
- [x] Nothing the owner does removes a customer's booking without saying so first.
- [x] Outside demo mode, the app won't start without an owner password.

## Every page
- [x] Usable at 375 px and 1280 px with no sideways scrolling.
- [x] Usable by keyboard alone, in an order that makes sense.
- [x] Usable with JavaScript off.
- [x] Text contrast is at least 4.5 to 1.
- [x] Empty, full, closed and error states are designed, not left over.

## The whole
- [x] `npm run check` passes: types, lint, tests, build.
- [x] A fresh clone runs with one command, with no keys and no accounts.
- [x] The README says what the app doesn't do.
