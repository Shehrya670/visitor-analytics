import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import path from "path";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext, localDevAdminEnabled } from "./context";
import { serveStatic, setupVite } from "./vite";
import { createRateLimiter } from "../lib/rateLimit";
import { startWebhookRetryLoop } from "../webhooks";

const INGEST_PATH = "/api/trpc/tracking.ingest";
const ingestLimiter = createRateLimiter({ windowMs: 60_000, max: Number(process.env.INGEST_RATE_LIMIT_PER_MINUTE ?? 240) });
const apiLimiter = createRateLimiter({ windowMs: 60_000, max: Number(process.env.API_RATE_LIMIT_PER_MINUTE ?? 600) });

/**
 * The tracker runs on customers' sites, so ingest must accept cross-origin
 * requests. Credentials are never allowed; authorization is the site key plus
 * the per-site origin check inside the procedure.
 */
function ingestCors(req: express.Request, res: express.Response, next: express.NextFunction) {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  next();
}

/** navigator.sendBeacon / no-preflight fetch send JSON as text/plain; hand tRPC a JSON request. */
function beaconBody(req: express.Request, _res: express.Response, next: express.NextFunction) {
  if (typeof req.body === "string") req.headers["content-type"] = "application/json";
  next();
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY === "true" ? true : process.env.TRUST_PROXY);
  // Ingest: CORS, rate limit and small bodies, registered before the general parsers.
  app.use(INGEST_PATH, ingestCors, ingestLimiter.middleware, express.text({ type: "text/plain", limit: "32kb" }), express.json({ limit: "32kb" }), beaconBody);
  app.use("/api", apiLimiter.middleware);
  // Serve the browser SDK so installs can point at this deployment directly.
  const trackerDir = path.resolve(process.cwd(), "tracker");
  app.get(["/tracker.js", "/tracker.min.js"], (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("application/javascript").sendFile(path.join(trackerDir, path.basename(req.path)));
  });
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "1mb", extended: true }));
  registerStorageProxy(app);
  registerOAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
  startWebhookRetryLoop();
  if (localDevAdminEnabled()) console.warn("[Auth] LOCAL_DEV_ADMIN is on: direct localhost requests are treated as admin. Never enable this outside local development.");
  else if (process.env.LOCAL_DEV_ADMIN === "true") console.warn("[Auth] LOCAL_DEV_ADMIN ignored because NODE_ENV is not development.");
}

startServer().catch(console.error);
