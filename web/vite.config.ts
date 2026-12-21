import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

type Handle = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

// Serves a stand-in API from the dev server so the screens can be built
// before the real API is running. It exists only in `vite dev` and is loaded
// on the server side, so its accepted answers never enter the browser bundle
// (rule 2). To use the real API instead, set VITE_API_URL in web/.env.local.
function mockApi(): Plugin {
  return {
    name: "barbarillion-mock-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        server
          .ssrLoadModule("/mock/server.ts")
          .then((mod) => (mod.handle as Handle)(req, res))
          .then((handled) => {
            if (!handled) next();
          }, next);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), mockApi()],
});
