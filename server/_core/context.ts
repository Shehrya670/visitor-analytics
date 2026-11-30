import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export const localDevAdminEnabled = () => process.env.LOCAL_DEV_ADMIN === "true" && process.env.NODE_ENV === "development";

/**
 * Local development only: treat direct loopback requests as an admin so the
 * dashboard can be used against a real local database without the hosted
 * OAuth provider. Requires LOCAL_DEV_ADMIN=true AND NODE_ENV=development, and
 * is refused for anything that arrived through a proxy.
 */
function localDevAdmin(req: CreateExpressContextOptions["req"]): User | null {
  if (!localDevAdminEnabled()) return null;
  if (req.headers["x-forwarded-for"] || req.headers["forwarded"] || req.headers["x-real-ip"]) return null;
  if (!LOOPBACK.has(req.socket?.remoteAddress ?? "")) return null;
  const now = new Date();
  return { id: 0, openId: "local-dev-admin", name: "Local admin", email: null, loginMethod: "local-dev", role: "admin", createdAt: now, updatedAt: now, lastSignedIn: now };
}

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch {
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user: user ?? localDevAdmin(opts.req),
  };
}
