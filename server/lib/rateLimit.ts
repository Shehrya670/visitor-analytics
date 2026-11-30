import type { NextFunction, Request, Response } from "express";

type Bucket = { count: number; resetAt: number };

/**
 * Fixed-window, in-memory rate limiter. Good enough for a single instance;
 * swap for a shared store (Redis) when running more than one server.
 */
export function createRateLimiter({ windowMs, max }: { windowMs: number; max: number }) {
  const buckets = new Map<string, Bucket>();

  const sweep = setInterval(() => {
    const now = Date.now();
    buckets.forEach((bucket, key) => {
      if (bucket.resetAt <= now) buckets.delete(key);
    });
  }, windowMs);
  sweep.unref?.();

  function hit(key: string) {
    const now = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs };
      buckets.set(key, fresh);
      return { allowed: true, remaining: max - 1, resetAt: fresh.resetAt };
    }
    bucket.count += 1;
    return { allowed: bucket.count <= max, remaining: Math.max(0, max - bucket.count), resetAt: bucket.resetAt };
  }

  function middleware(req: Request, res: Response, next: NextFunction) {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const result = hit(key);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(result.remaining));
    if (!result.allowed) {
      res.setHeader("Retry-After", String(Math.ceil((result.resetAt - Date.now()) / 1000)));
      res.status(429).json({ error: "Too many requests" });
      return;
    }
    next();
  }

  return { hit, middleware };
}
