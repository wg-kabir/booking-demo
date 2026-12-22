import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { createApp } from "./app.tsx";
import { readConfig } from "./config.ts";
import { createEngine } from "./engine/engine.ts";
import { openDatabase } from "./engine/open.ts";
import { seedDemo, seedShop } from "./engine/seed.ts";
import type { Send } from "./proof/routes.tsx";

function configOrExit() {
  try {
    return readConfig(process.env);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
}

const { demo, ownerPassword, databaseFile, host, port } = configOrExit();
mkdirSync(dirname(databaseFile), { recursive: true });
const db = openDatabase(databaseFile);
const engine = createEngine(db);
seedShop(db);
if (demo) seedDemo(db, engine);

const self = `http://127.0.0.1:${port}`;
const sendToSelf: Send = (path, form) =>
  fetch(self + path, {
    method: "POST",
    body: form,
    redirect: "manual",
    headers: { Origin: self },
  });

const app = new Hono();
app.use(
  "/assets/*",
  serveStatic({
    root: fileURLToPath(new URL(".", import.meta.url)),
    onFound: (_path, c) => c.header("Cache-Control", "no-cache"),
  }),
);
app.route("/", createApp({ engine, demo, ownerPassword, sendToSelf }));

serve({ fetch: app.fetch, port, hostname: host }, () => {
  console.log(`\n  Customer side  http://localhost:${port}`);
  console.log(`  Owner side     http://localhost:${port}/owner`);
  if (demo) console.log(`  Double-booking http://localhost:${port}/proof`);
  console.log("");
});
