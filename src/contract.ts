/**
 * The agreement between the booking engine and the pages.
 *
 * Instants are whole seconds since 1970, UTC. Days are YYYY-MM-DD in the shop's time zone.
 * Times of day in opening hours are minutes after midnight on the shop's wall clock (0 to 1440).
 */

export type Instant = number;
export type Day = string;

/** Monday is 1, Sunday is 7. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** The bicycle part a service works on. The drawing lights this part up. */
export type BikePart = "tyre" | "brakes" | "wheel" | "drivetrain" | "whole";

export interface Shop {
  name: string;
  timeZone: string;
  /** A new slot is offered this often, counted from opening time. A multiple of 15. */
  slotEveryMinutes: number;
  /** A slot can be booked up to this long before it starts. */
  minNoticeMinutes: number;
  /** How many days ahead can be booked, counting today as day 0. */
  horizonDays: number;
  /** A customer can cancel online up to this long before the start. */
  cancelNoticeMinutes: number;
  phone: string;
  address: string;
}

export interface Service {
  id: string;
  name: string;
  blurb: string;
  minutes: number;
  priceCents: number;
  part: BikePart;
}

export interface Span {
  startsAt: Instant;
  endsAt: Instant;
}

/** What the public may see of a day: when the shop is open and when the stand is taken. No names. */
export interface DayShape {
  day: Day;
  open: Span[];
  held: Span[];
}

export interface Booking extends Span {
  id: number;
  /** Short and readable aloud, such as QT-4K7M. It is not a secret and opens nothing. */
  reference: string;
  serviceId: string;
  /** Name, length and price as they were when booked. */
  serviceName: string;
  minutes: number;
  priceCents: number;
  customerName: string;
  customerEmail: string;
  bike: string;
  note: string;
  status: "booked" | "cancelled";
  cancelledBy: "customer" | "owner" | null;
  createdAt: Instant;
}

export interface Block extends Span {
  id: number;
  reason: string;
}

export interface OwnerDay {
  day: Day;
  open: Span[];
  /** Active bookings only, earliest first. */
  bookings: Booking[];
  blocks: Block[];
}

export interface OpenHours {
  opensMinute: number;
  closesMinute: number;
}

/** Every weekday is present. An empty list means closed. Two entries mean a lunch break. */
export type WeekHours = Record<Weekday, OpenHours[]>;

export interface Email {
  id: number;
  to: string;
  subject: string;
  body: string;
  createdAt: Instant;
}

export interface BookRequest {
  serviceId: string;
  startsAt: Instant;
  customerName: string;
  customerEmail: string;
  bike: string;
  note: string;
}

export type BookResult =
  | { ok: true; booking: Booking; token: string }
  /** "taken": the database refused, because some of that time is already held. */
  | { ok: false; reason: "taken" | "not_offered" | "unknown_service" }
  | { ok: false; reason: "invalid"; fields: Partial<Record<keyof BookRequest, string>> };

export type CancelResult =
  | { ok: true; booking: Booking }
  | { ok: false; reason: "not_found" | "already_cancelled" | "too_late" };

export type BlockResult =
  | { ok: true; block: Block }
  /** `bookings` and `blocks` are what is in the way. Nothing was changed. */
  | { ok: false; reason: "in_use"; bookings: Booking[]; blocks: Block[] }
  | { ok: false; reason: "invalid"; message: string };

export type HoursResult =
  /** `outside` lists upcoming bookings that now fall outside opening hours. They are kept. */
  { ok: true; outside: Booking[] } | { ok: false; reason: "invalid"; message: string };

export interface Engine {
  now(): Instant;
  today(): Day;

  shop(): Shop;
  services(): Service[];
  service(id: string): Service | undefined;
  hours(): WeekHours;

  /** Slots that can be booked right now for this service, earliest first. */
  freeSlots(serviceId: string, day: Day): Span[];
  dayShape(day: Day): DayShape;
  book(request: BookRequest): BookResult;
  /** `origin`, such as http://localhost:4321, is used to write the private link in the email. */
  sendConfirmation(booking: Booking, token: string, origin: string): void;
  bookingByToken(token: string): Booking | undefined;
  cancelByToken(token: string): CancelResult;

  ownerDay(day: Day): OwnerDay;
  /** Blocks part of one day. Times are wall-clock minutes on `day`, on quarter-hours. */
  block(request: { day: Day; fromMinute: number; toMinute: number; reason: string }): BlockResult;
  /** False if there was no such block. */
  unblock(id: number): boolean;
  setHours(weekday: Weekday, hours: OpenHours[]): HoursResult;
  /** Cancels at any time and writes the customer an email that includes `message`. */
  cancelByOwner(id: number, message: string): CancelResult;
  booking(id: number): Booking | undefined;
  /** Newest first. */
  outbox(): Email[];

  createSession(): string;
  hasSession(token: string): boolean;
  endSession(token: string): void;
}

/** What each set of pages is given. `demo` opens the owner side without a password. */
export interface PageDeps {
  engine: Engine;
  demo: boolean;
}

export interface OwnerDeps extends PageDeps {
  /** Null only in demo mode. */
  ownerPassword: string | null;
}
