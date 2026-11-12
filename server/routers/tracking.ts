import { z } from "zod";
import { ingestTracking } from "../db";
import { publicProcedure, router } from "../_core/trpc";

const trackingEvent = z.object({
  name: z.string().min(1).max(160),
  category: z.string().max(80).optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
});

export const trackingRouter = router({
  ingest: publicProcedure
    .input(
      z.object({
        siteKey: z.string().min(2).max(128),
        anonymousId: z.string().min(3).max(128),
        sessionKey: z.string().min(3).max(160),
        url: z.string().max(1024),
        path: z.string().min(1).max(512),
        title: z.string().max(255).optional(),
        referrer: z.string().max(1024).optional(),
        type: z.enum(["pageview", "event", "heartbeat"]).default("pageview"),
        event: trackingEvent.optional(),
        durationSeconds: z.number().int().min(0).max(86400).optional(),
        scrollDepth: z.number().int().min(0).max(100).optional(),
        deviceType: z.string().max(64).optional(),
        browser: z.string().max(80).optional(),
        os: z.string().max(80).optional(),
        country: z.string().max(80).optional(),
        city: z.string().max(120).optional(),
      }),
    )
    .mutation(({ input }) => ingestTracking(input)),
});
