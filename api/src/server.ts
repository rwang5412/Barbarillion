import { createPool } from "@barbarillion/db";
import { serve } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { createApp } from "./app";
import { type ApiConfig, loadConfig } from "./config";
import { fakeVerifier, googleVerifier, unavailableVerifier } from "./google";
import { clientIpFrom } from "./ratelimit";

function readConfig(): ApiConfig {
  try {
    return loadConfig(process.env);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
const config = readConfig();

const pool = createPool(config.databaseUrl, config.databasePoolMax);
pool.on("error", (err) => console.error(JSON.stringify({ level: "error", message: `pg: ${err.message}` })));

const verifyGoogle = config.devFakeSignin
  ? fakeVerifier(config.allowedEmailDomain)
  : config.googleClientId
    ? googleVerifier(config.googleClientId)
    : unavailableVerifier;

const app = createApp({
  pool,
  config,
  verifyGoogle,
  log: (entry) => console.log(JSON.stringify({ level: "info", time: new Date().toISOString(), ...entry })),
  // The caller's address is read from X-Forwarded-For, counting back past
  // the proxies in front of this server (TRUSTED_PROXY_HOPS). The leftmost
  // entry is never trusted: the caller writes it.
  clientIp: (c) => clientIpFrom(c.req.header("x-forwarded-for"), config.trustedProxyHops, getConnInfo(c).remote.address),
});

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(JSON.stringify({ level: "info", message: `API listening on :${info.port}`, env: config.env }));
});

const shutdown = () => {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
