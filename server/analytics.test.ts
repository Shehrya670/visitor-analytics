import { describe, expect, it } from "vitest";
import { getAnalyticsOverview, listVisitors } from "./db";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

describe("analytics data helpers", () => {
  it("returns a dashboard-ready overview shape", async () => {
    const overview = await getAnalyticsOverview("7d");
    expect(overview.totals).toMatchObject({ visitors: expect.any(Number), sessions: expect.any(Number), pageViews: expect.any(Number), events: expect.any(Number) });
    expect(overview.series.length).toBeGreaterThan(0);
    expect(overview.activity.length).toBeGreaterThan(0);
  });

  it("filters demo visitor profiles by search and status", async () => {
    const visitors = await listVisitors("avery", "active");
    expect(visitors.length).toBeGreaterThan(0);
    expect(visitors[0]?.name).toContain("Avery");
  });
});

describe("tracking.ingest validation", () => {
  it("rejects a malformed tracking payload before persistence", async () => {
    const ctx = { user: null, req: {} as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
    const caller = appRouter.createCaller(ctx);
    await expect(caller.tracking.ingest({
      siteKey: "x",
      anonymousId: "x",
      sessionKey: "x",
      url: "https://example.com",
      path: "/",
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
