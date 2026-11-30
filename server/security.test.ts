import { afterEach, describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import { originAllowed } from "./ingest";
import { assertSafeOutboundUrl, isPrivateAddress } from "./lib/urlSafety";
import { openSecret, sealSecret } from "./lib/secretBox";
import { backoffMs, matchesEvent, MAX_ATTEMPTS, signPayload } from "./webhooks";
import { createRateLimiter } from "./lib/rateLimit";

type User = NonNullable<TrpcContext["user"]>;
const user = (role: User["role"]): User => ({ id: 1, openId: "u1", email: "u@example.com", name: "U", loginMethod: "manus", role, createdAt: new Date(), updatedAt: new Date(), lastSignedIn: new Date() });
const ctx = (u: User | null): TrpcContext => ({ user: u, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] });

const originalDbUrl = process.env.DATABASE_URL;
afterEach(() => {
  if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDbUrl;
});

describe("workspace access control", () => {
  it("rejects anonymous callers once a database is configured", async () => {
    process.env.DATABASE_URL = "mysql://user:pass@127.0.0.1:1/none";
    const caller = appRouter.createCaller(ctx(null));
    await expect(caller.analytics.visitors()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.webhooks.create({ name: "CRM", url: "https://example.com/hook", secret: "x".repeat(32), eventTypes: "event.*" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.insights.refresh()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects signed-in non-admin users", async () => {
    process.env.DATABASE_URL = "mysql://user:pass@127.0.0.1:1/none";
    const caller = appRouter.createCaller(ctx(user("user")));
    await expect(caller.analytics.overview({ range: "7d" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.sites.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("reports access state for the dashboard gate", async () => {
    process.env.DATABASE_URL = "mysql://user:pass@127.0.0.1:1/none";
    expect(await appRouter.createCaller(ctx(null)).auth.access()).toMatchObject({ canView: false, signedIn: false, sampleMode: false });
    expect(await appRouter.createCaller(ctx(user("admin"))).auth.access()).toMatchObject({ canView: true, isAdmin: true });
  });
});

describe("tracking.ingest validation", () => {
  const valid = { siteKey: "site_abc123", anonymousId: "v_abcdef12", sessionKey: "s_abcdef12", url: "https://example.com/", path: "/" };

  it("rejects malformed payloads before persistence", async () => {
    const caller = appRouter.createCaller(ctx(null));
    await expect(caller.tracking.ingest({ ...valid, siteKey: "x" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.tracking.ingest({ ...valid, url: "not a url" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.tracking.ingest({ ...valid, type: "event" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("caps event property payload size", async () => {
    const caller = appRouter.createCaller(ctx(null));
    await expect(caller.tracking.ingest({ ...valid, type: "event", event: { name: "big", properties: { blob: "x".repeat(5000) } } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("accepts a valid payload in sample mode without persisting", async () => {
    delete process.env.DATABASE_URL;
    await expect(appRouter.createCaller(ctx(null)).tracking.ingest(valid)).resolves.toEqual({ accepted: true, persisted: false });
  });
});

describe("origin allow-list", () => {
  it("accepts the registered domain and its subdomains only", () => {
    expect(originAllowed("https://example.com", "example.com")).toBe(true);
    expect(originAllowed("https://www.example.com", "example.com")).toBe(true);
    expect(originAllowed("https://shop.example.com", "example.com")).toBe(true);
    expect(originAllowed("https://evil-example.com", "example.com")).toBe(false);
    expect(originAllowed("https://example.com.evil.io", "example.com")).toBe(false);
    expect(originAllowed("garbage", "example.com")).toBe(false);
  });
});

describe("outbound webhook URL safety", () => {
  it("classifies private and loopback addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "::ffff:127.0.0.1"]) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) expect(isPrivateAddress(ip)).toBe(false);
  });

  it("rejects internal destinations without a network lookup", async () => {
    await expect(assertSafeOutboundUrl("http://localhost:3000/hook")).rejects.toThrow();
    await expect(assertSafeOutboundUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow();
    await expect(assertSafeOutboundUrl("https://10.0.0.5/hook")).rejects.toThrow();
    await expect(assertSafeOutboundUrl("ftp://example.com/hook")).rejects.toThrow();
    await expect(assertSafeOutboundUrl("https://user:pw@93.184.216.34/")).rejects.toThrow();
    await expect(assertSafeOutboundUrl("https://93.184.216.34/hook")).resolves.toBeInstanceOf(URL);
  });
});

describe("webhook delivery mechanics", () => {
  it("encrypts secrets at rest and still reads legacy plaintext", () => {
    const sealed = sealSecret("whsec_super_secret_value");
    expect(sealed).not.toContain("super_secret");
    expect(openSecret(sealed)).toBe("whsec_super_secret_value");
    expect(openSecret("legacy-plaintext-secret")).toBe("legacy-plaintext-secret");
  });

  it("backs off exponentially and caps attempts", () => {
    expect([1, 2, 3, 4, 5].map(backoffMs)).toEqual([30_000, 60_000, 120_000, 240_000, 480_000]);
    expect(backoffMs(30)).toBe(60 * 60_000);
    expect(MAX_ATTEMPTS).toBe(6);
  });

  it("matches subscription patterns", () => {
    expect(matchesEvent("pageview.*,event.*", "event.recorded")).toBe(true);
    expect(matchesEvent("pageview.*", "event.recorded")).toBe(false);
    expect(matchesEvent("*", "anything")).toBe(true);
  });

  it("signs timestamp.body with HMAC-SHA256", () => {
    expect(signPayload("secret", "1700000000", "{}")).toBe(signPayload("secret", "1700000000", "{}"));
    expect(signPayload("secret", "1700000000", "{}")).not.toBe(signPayload("secret", "1700000001", "{}"));
  });
});

describe("rate limiter", () => {
  it("blocks after the per-window budget", () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
    expect([1, 2, 3, 4].map(() => limiter.hit("ip").allowed)).toEqual([true, true, true, false]);
    expect(limiter.hit("other-ip").allowed).toBe(true);
  });
});
