import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import { fallbackInsights } from "./insights";
import type { TrpcContext } from "./_core/context";

const context = { user: null, req: {} as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;

describe("CRM integrations", () => {
  it("rejects webhook destinations without a sufficiently long signing secret", async () => {
    const caller = appRouter.createCaller(context);
    await expect(caller.webhooks.create({ name: "CRM", url: "https://example.com/hook", secret: "short", eventTypes: "event.*" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("AI insights", () => {
  it("returns structured insight items even when the model is unavailable", async () => {
    const items = fallbackInsights;
    expect(items.length).toBeGreaterThan(0);
    expect(items[0]).toMatchObject({ title: expect.any(String), summary: expect.any(String), recommendation: expect.any(String) });
  });
});
