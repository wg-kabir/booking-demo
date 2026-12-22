export interface Config {
  demo: boolean;
  /** Null only in demo mode. */
  ownerPassword: string | null;
  databaseFile: string;
  host: string;
  port: number;
}

/** Throws a sentence worth showing if the shop would start with its owner side open by accident. */
export function readConfig(env: Record<string, string | undefined>): Config {
  const demo = env.DEMO === "1";
  const ownerPassword = demo ? null : env.OWNER_PASSWORD || null;
  if (!demo && !ownerPassword) {
    throw new Error("Set OWNER_PASSWORD to start the shop, or use `npm run demo` to look around.");
  }
  return {
    demo,
    ownerPassword,
    databaseFile: env.DATABASE_FILE || "data/shop.db",
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 4321),
  };
}
