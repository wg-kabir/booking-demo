import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { secureHeaders } from "hono/secure-headers";
import type { OwnerDeps } from "./contract.ts";
import { customerRoutes } from "./customer/routes.tsx";
import { ownerRoutes } from "./owner/routes.tsx";
import { proofRoutes, type Send } from "./proof/routes.tsx";
import { MessagePage } from "./ui/layout.tsx";

export function createApp(deps: OwnerDeps & { sendToSelf?: Send }): Hono {
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
      },
      // Private booking links live in the address, so never pass the address on.
      referrerPolicy: "same-origin",
      strictTransportSecurity: false,
    }),
  );
  app.use(csrf());

  app.route("/owner", ownerRoutes(deps));
  app.route("/", customerRoutes(deps));
  if (deps.demo) {
    const send: Send = async (path, form) =>
      app.request(path, {
        method: "POST",
        body: form,
        headers: { Origin: "http://localhost" },
      });
    app.route("/proof", proofRoutes({ engine: deps.engine, send: deps.sendToSelf ?? send }));
  }

  app.notFound((c) =>
    c.html(
      <MessagePage
        title="There's no page here"
        text="The link may be old, or part of it may be missing."
        shop={deps.engine.shop()}
        demo={deps.demo}
        side="customer"
        href="/"
        link="See repairs and times"
      />,
      404,
    ),
  );
  return app;
}
