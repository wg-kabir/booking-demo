import { raw } from "hono/html";
import type { Child, FC } from "hono/jsx";
import type { Shop } from "../contract.ts";
import { Mark } from "./bike.tsx";

interface PageProps {
  title: string;
  shop: Shop;
  demo: boolean;
  /** Which side of the demo this is, so the demo bar can mark it. */
  side: "customer" | "owner" | "proof";
  /** The header sits on the painted panel that opens the page. */
  onPaint?: boolean;
  /** Links or buttons at the right of the shop bar. */
  nav?: Child;
  /** Loads /assets/<script>.js, which may only improve the page. */
  script?: "customer" | "owner" | "proof";
  children?: Child;
}

const sides = [
  ["customer", "/", "Customer side"],
  ["owner", "/owner", "Owner side"],
  ["proof", "/proof", "Try to double-book it"],
] as const;

export const Page: FC<PageProps> = (props) => (
  <>
    {raw("<!doctype html>")}
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${props.title} · ${props.shop.name}`}</title>
        <meta name="theme-color" content={props.demo ? "#10231e" : "#a6dccd"} />
        <link rel="icon" href="/assets/icon.svg" type="image/svg+xml" />
        <link rel="stylesheet" href="/assets/site.css" />
        {props.script && <script type="module" src={`/assets/${props.script}.js`} />}
      </head>
      <body>
        <a class="skip" href="#main">
          Skip to the page
        </a>
        {props.demo && (
          <div class="demo-bar">
            <div class="wrap">
              <p>Demo shop with invented bookings</p>
              <nav aria-label="Demo">
                {sides.map(([side, href, label]) => (
                  <a href={href} aria-current={side === props.side ? "page" : undefined}>
                    {label}
                  </a>
                ))}
              </nav>
            </div>
          </div>
        )}
        <header class={props.onPaint ? "shop-bar on-paint" : "shop-bar"}>
          <div class="wrap">
            <a class="brand" href={props.side === "owner" ? "/owner" : "/"}>
              <Mark />
              <span>{props.shop.name}</span>
            </a>
            {props.nav}
          </div>
        </header>
        <main id="main" tabindex={-1}>
          {props.children}
        </main>
        <footer class="foot small">
          <div class="wrap">
            <p>{props.shop.address}</p>
            <p>{props.shop.phone}</p>
          </div>
        </footer>
      </body>
    </html>
  </>
);

/** For "not found", "that didn't work" and the like: a heading, a sentence, and a way on. */
export const MessagePage: FC<
  Omit<PageProps, "children"> & { text: string; href: string; link: string }
> = (props) => (
  <Page {...props}>
    <div class="wrap">
      <div class="message-page">
        <h1>{props.title}</h1>
        <p>{props.text}</p>
        <a class="button" href={props.href}>
          {props.link}
        </a>
      </div>
    </div>
  </Page>
);
