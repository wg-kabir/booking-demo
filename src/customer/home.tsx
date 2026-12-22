import type { FC } from "hono/jsx";
import type { OpenHours, Service, Shop, Weekday, WeekHours } from "../contract.ts";
import { formatMinutes, formatPrice, formatTime, instantAt } from "../time.ts";
import { Bike } from "../ui/bike.tsx";
import { Page } from "../ui/layout.tsx";
import { telHref } from "./words.ts";

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Opening hours are wall-clock minutes with no date, so any day in UTC formats them faithfully.
const clock = (minute: number) => formatTime(instantAt("2000-01-03", minute, "UTC"), "UTC");

const hoursText = (spans: OpenHours[]) =>
  spans.map((span) => `${clock(span.opensMinute)} to ${clock(span.closesMinute)}`).join(", ") ||
  "Closed";

interface HomeProps {
  shop: Shop;
  demo: boolean;
  services: Service[];
  hours: WeekHours;
}

export const Home: FC<HomeProps> = ({ shop, demo, services, hours }) => (
  <Page title="Bike repairs" shop={shop} demo={demo} side="customer" onPaint script="customer">
    {/* The bike and the price list share this parent so CSS can light a part from a row. */}
    <div class="c-shop">
      <div class="c-hero">
        <div class="wrap">
          <div class="c-pitch">
            <h1>One stand. One bike on it at a time.</h1>
            <p>
              So the time you pick is yours alone. Choose a job, choose a time, bring the bike. No
              account needed.
            </p>
          </div>
          <div class="c-bike">
            <Bike />
          </div>
        </div>
      </div>
      <section class="wrap c-services" aria-labelledby="services">
        <h2 id="services">Pick a repair</h2>
        <ul class="c-prices">
          {services.map((service) => (
            <li>
              <a class="c-price" href={`/book/${service.id}`} data-part={service.part}>
                <span class="c-name">{service.name}</span>
                <span class="c-blurb">{service.blurb}</span>
                <span class="c-length figure">{formatMinutes(service.minutes)}</span>
                <span class="c-cost figure">{formatPrice(service.priceCents)}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
    <section class="wrap c-hours" aria-labelledby="hours">
      <div>
        <h2 id="hours">Opening hours</h2>
        <p>
          {shop.address}. Questions go to <a href={telHref(shop.phone)}>{shop.phone}</a>.
        </p>
        <p class="soft">
          You can cancel online until {formatMinutes(shop.cancelNoticeMinutes)} before your time.
        </p>
      </div>
      <dl>
        {weekdays.map((name, index) => (
          <div>
            <dt>{name}</dt>
            <dd class="figure">{hoursText(hours[(index + 1) as Weekday])}</dd>
          </div>
        ))}
      </dl>
    </section>
  </Page>
);
