import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { createWebhookEndpoint, deleteWebhookEndpoint, listWebhookDeliveries, listWebhookEndpoints, retryDueWebhookDeliveries, testWebhookEndpoint, toggleWebhookEndpoint } from "../webhooks";

export const webhooksRouter = router({
  endpoints: publicProcedure.query(() => listWebhookEndpoints()),
  deliveries: publicProcedure.input(z.object({ limit: z.number().int().min(1).max(100).default(20) }).optional()).query(({ input }) => listWebhookDeliveries(input?.limit ?? 20)),
  create: publicProcedure.input(z.object({ name: z.string().min(2).max(160), url: z.string().url().max(1024), secret: z.string().min(16).max(255), eventTypes: z.string().min(1).max(512).default("visitor.*,event.*") })).mutation(({ input }) => createWebhookEndpoint(input)),
  toggle: publicProcedure.input(z.object({ id: z.number().int().positive(), enabled: z.boolean() })).mutation(({ input }) => toggleWebhookEndpoint(input.id, input.enabled)),
  delete: publicProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ input }) => deleteWebhookEndpoint(input.id)),
  test: publicProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ input }) => testWebhookEndpoint(input.id)),
  retryDue: publicProcedure.mutation(() => retryDueWebhookDeliveries()),
});
