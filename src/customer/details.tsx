import type { Child, FC } from "hono/jsx";
import type { BookRequest, Service, Shop, Span } from "../contract.ts";
import { dayOf, formatDay, formatMinutes, formatPrice, formatTime } from "../time.ts";
import { Page } from "../ui/layout.tsx";
import { dayText, telHref, timeRange, zoneNote } from "./words.ts";

export type Typed = Pick<BookRequest, "customerName" | "customerEmail" | "bike" | "note">;
export type Errors = Partial<Record<keyof BookRequest, string>>;

export const blank: Typed = { customerName: "", customerEmail: "", bike: "", note: "" };

interface DetailsProps {
  shop: Shop;
  demo: boolean;
  service: Service;
  slot: Span;
  typed: Typed;
  errors?: Errors;
  /** Set when the wanted time was refused. `others` are the free times to offer instead. */
  lost?: { reason: "taken" | "not_offered"; others: Span[] };
}

const labels: Record<keyof Typed, string> = {
  customerName: "Your name",
  customerEmail: "Email",
  bike: "Which bike",
  note: "Anything we should know",
};

export const Details: FC<DetailsProps> = (props) => {
  const { shop, demo, service, slot, typed, errors = {}, lost } = props;
  const action = `/book/${service.id}/${slot.startsAt}`;
  const heading = lost ? "Pick another time" : "Your details";
  const wrong = Object.entries(errors) as [keyof BookRequest, string][];
  return (
    <Page title={heading} shop={shop} demo={demo} side="customer" script="customer">
      <div class="wrap c-details">
        <header class="c-head">
          <a class="c-back" href={`/book/${service.id}?day=${dayOf(slot.startsAt, shop.timeZone)}`}>
            Other times
          </a>
          <h1>{heading}</h1>
        </header>
        <aside class="c-summary" data-lost={lost ? "" : undefined} aria-label="Your booking">
          <p class="c-what">{service.name}</p>
          <p class="c-when">
            {dayText(slot.startsAt, shop)}
            <br />
            <span class="figure">{timeRange(slot.startsAt, slot.endsAt, shop)}</span>
          </p>
          {lost && <p class="c-unavailable">Not available</p>}
          <p class="c-cost-line">
            <span>{formatMinutes(service.minutes)}</span>
            <span class="figure">{formatPrice(service.priceCents)}</span>
          </p>
          <p class="small c-zone">{zoneNote(slot.startsAt, shop)}</p>
        </aside>
        <form class="c-form" method="post" action={action} novalidate>
          {lost && <Lost {...props} lost={lost} />}
          {wrong.length > 0 && (
            <div class="notice bad" role="alert" tabindex={-1} autofocus>
              <h2>Check these and try again</h2>
              <ul>
                {wrong.map(([field, message]) => (
                  <li>{field in labels ? <a href={`#${field}`}>{message}</a> : message}</li>
                ))}
              </ul>
            </div>
          )}
          <Field name="customerName" typed={typed} errors={errors}>
            {(attrs) => <input {...attrs} autocomplete="name" maxlength={80} required />}
          </Field>
          <Field
            name="customerEmail"
            hint="Your confirmation goes here."
            typed={typed}
            errors={errors}
          >
            {(attrs) => (
              <input {...attrs} type="email" autocomplete="email" maxlength={254} required />
            )}
          </Field>
          <Field
            name="bike"
            hint="Optional. “Green commuter” is plenty."
            typed={typed}
            errors={errors}
          >
            {(attrs) => <input {...attrs} maxlength={80} />}
          </Field>
          <Field name="note" hint="Optional." typed={typed} errors={errors}>
            {({ value, ...attrs }) => (
              <textarea {...attrs} maxlength={500}>
                {value}
              </textarea>
            )}
          </Field>
          {!lost?.others.length && (
            <button class="button c-book" type="submit">
              Book this time
            </button>
          )}
        </form>
      </div>
    </Page>
  );
};

const Lost: FC<DetailsProps & { lost: NonNullable<DetailsProps["lost"]> }> = (props) => {
  const { shop, service, slot, lost } = props;
  const wantedDay = dayOf(slot.startsAt, shop.timeZone);
  return (
    <div class="notice bad c-lost" role="alert">
      {/* Enter in a field presses a form's first button. That must not book a time nobody chose. */}
      <button class="sr-only" type="submit" tabindex={-1}>
        Try {formatTime(slot.startsAt, shop.timeZone)} again
      </button>
      <h2>
        {lost.reason === "taken"
          ? "Someone else just got that time."
          : "That time isn’t offered anymore."}
      </h2>
      {lost.others.length ? (
        <>
          <p>Your details are still here. Choose a time to book it straight away.</p>
          <ul class="c-others">
            {lost.others.map((other) => {
              const day = dayOf(other.startsAt, shop.timeZone);
              return (
                <li>
                  <button
                    class="button"
                    type="submit"
                    formaction={`/book/${service.id}/${other.startsAt}`}
                  >
                    <span class="figure">Book {formatTime(other.startsAt, shop.timeZone)}</span>
                    <small>{day === wantedDay ? "same day" : formatDay(day, "short")}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p>
          We couldn’t find another free time to offer. You can try again with the button below, or
          call <a href={telHref(shop.phone)}>{shop.phone}</a>.
        </p>
      )}
      <p class="small">
        <a href={`/book/${service.id}?day=${wantedDay}`}>See every free time</a>
        {lost.others.length > 0 && " (you would type your details again)"}
      </p>
    </div>
  );
};

interface Attrs {
  id: string;
  name: string;
  value: string;
  "aria-invalid": "true" | undefined;
  "aria-describedby": string | undefined;
}

interface FieldProps {
  name: keyof Typed;
  hint?: string;
  typed: Typed;
  errors: Errors;
  children: (attrs: Attrs) => Child;
}

const Field = ({ name, hint, typed, errors, children: draw }: FieldProps) => {
  const error = errors[name];
  const described = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ");
  return (
    <div class="field">
      <label for={name}>{labels[name]}</label>
      {hint && (
        <span class="hint" id={`${name}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span class="error" id={`${name}-error`}>
          {error}
        </span>
      )}
      {draw({
        id: name,
        name,
        value: typed[name],
        "aria-invalid": error ? "true" : undefined,
        "aria-describedby": described || undefined,
      })}
    </div>
  );
};
