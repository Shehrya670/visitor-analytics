import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { ingestTracking } from "../ingest";

const MAX_PROPERTIES_BYTES = 4096;

const trackingEvent = z.object({
  name: z.string().trim().min(1).max(160).regex(/^[\w.:\- ]+$/, "Event names may contain letters, numbers, spaces and . _ : -"),
  category: z.string().trim().max(80).optional(),
  properties: z
    .record(z.string().max(80), z.unknown())
    .optional()
    .refine(value => !value || JSON.stringify(value).length <= MAX_PROPERTIES_BYTES, `Event properties must be under ${MAX_PROPERTIES_BYTES} bytes`),
});

export const trackingInput = z
  .object({
    siteKey: z.string().min(6).max(128),
    anonymousId: z.string().min(6).max(128),
    sessionKey: z.string().min(6).max(160),
    url: z.string().url().max(1024),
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
  })
  .refine(value => value.type !== "event" || Boolean(value.event), { message: "Event payloads require an event object", path: ["event"] });

/** Public by design: called from visitors' browsers. Protected by site key, origin check, CORS and rate limiting (see server/_core/index.ts). */
export const trackingRouter = router({
  ingest: publicProcedure
    .input(trackingInput)
    .mutation(({ input, ctx }) => ingestTracking(input, { origin: ctx.req?.headers?.origin ?? null })),
});
