import { z } from "zod";
import { workspaceProcedure, router } from "../_core/trpc";
import { createWebhookEndpoint, deleteWebhookEndpoint, listWebhookDeliveries, listWebhookEndpoints, retryDueWebhookDeliveries, testWebhookEndpoint, toggleWebhookEndpoint } from "../webhooks";

const id = z.object({ id: z.number().int().positive() });
const eventTypes = z
  .string()
  .min(1)
  .max(512)
  .regex(/^\s*[a-z*][a-z.*_]*(\s*,\s*[a-z*][a-z.*_]*)*\s*$/i, "Use comma-separated event patterns, e.g. pageview.*,event.*");

export const webhooksRouter = router({
  endpoints: workspaceProcedure.query(() => listWebhookEndpoints()),
  deliveries: workspaceProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(20) }).optional())
    .query(({ input }) => listWebhookDeliveries(input?.limit ?? 20)),
  create: workspaceProcedure
    .input(z.object({ name: z.string().trim().min(2).max(160), url: z.string().url().max(1024), secret: z.string().min(16).max(128), eventTypes: eventTypes.default("pageview.*,event.*") }))
    .mutation(({ input }) => createWebhookEndpoint(input)),
  toggle: workspaceProcedure.input(id.extend({ enabled: z.boolean() })).mutation(({ input }) => toggleWebhookEndpoint(input.id, input.enabled)),
  delete: workspaceProcedure.input(id).mutation(({ input }) => deleteWebhookEndpoint(input.id)),
  test: workspaceProcedure.input(id).mutation(({ input }) => testWebhookEndpoint(input.id)),
  retryDue: workspaceProcedure.mutation(() => retryDueWebhookDeliveries()),
});
