import crypto from "node:crypto";
import { and, asc, desc, eq, lte } from "drizzle-orm";
import { getDb } from "./db";
import { webhookDeliveries, webhookEndpoints } from "../drizzle/schema";

export type WebhookEventType = "pageview.recorded" | "event.recorded" | "session.heartbeat";

type EndpointInput = {
  name: string;
  url: string;
  secret: string;
  eventTypes: string;
};

const demoEndpoint = {
  id: 0,
  name: "CRM event bridge",
  url: "https://crm.example.com/hooks/visitor-signal",
  secret: "",
  eventTypes: "pageview.*,event.*",
  enabled: true,
  lastDeliveryAt: new Date(Date.now() - 42_000),
  lastStatus: 200,
  failureCount: 0,
  createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  updatedAt: new Date(Date.now() - 42_000),
};

const demoDeliveries = [
  { id: 1, endpointId: 0, eventType: "event.recorded", status: "delivered", attempts: 1, responseStatus: 200, responseBody: "accepted", nextAttemptAt: null, deliveredAt: new Date(Date.now() - 42_000), createdAt: new Date(Date.now() - 42_000) },
  { id: 2, endpointId: 0, eventType: "pageview.recorded", status: "delivered", attempts: 1, responseStatus: 200, responseBody: "accepted", nextAttemptAt: null, deliveredAt: new Date(Date.now() - 98_000), createdAt: new Date(Date.now() - 98_000) },
  { id: 3, endpointId: 0, eventType: "event.recorded", status: "failed", attempts: 2, responseStatus: 503, responseBody: "upstream unavailable", nextAttemptAt: new Date(Date.now() + 18_000), deliveredAt: null, createdAt: new Date(Date.now() - 140_000) },
];

export async function listWebhookEndpoints() {
  const db = await getDb();
  if (!db) return [demoEndpoint];
  const rows = await db.select().from(webhookEndpoints).orderBy(desc(webhookEndpoints.createdAt));
  return rows.length ? rows.map(({ secret: _secret, ...safe }) => safe) : [demoEndpoint];
}

export async function listWebhookDeliveries(limit = 20) {
  const db = await getDb();
  if (!db) return demoDeliveries;
  const rows = await db.select({ id: webhookDeliveries.id, endpointId: webhookDeliveries.endpointId, eventType: webhookDeliveries.eventType, status: webhookDeliveries.status, attempts: webhookDeliveries.attempts, responseStatus: webhookDeliveries.responseStatus, responseBody: webhookDeliveries.responseBody, nextAttemptAt: webhookDeliveries.nextAttemptAt, deliveredAt: webhookDeliveries.deliveredAt, createdAt: webhookDeliveries.createdAt }).from(webhookDeliveries).orderBy(desc(webhookDeliveries.createdAt)).limit(limit);
  return rows.length ? rows : demoDeliveries;
}

export async function createWebhookEndpoint(input: EndpointInput) {
  const db = await getDb();
  if (!db) return { ...demoEndpoint, name: input.name, url: input.url, eventTypes: input.eventTypes, secret: undefined };
  const result = await db.insert(webhookEndpoints).values(input);
  const id = Number(result[0]?.insertId ?? 0);
  const row = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id)).limit(1);
  if (!row[0]) throw new Error("Webhook endpoint could not be created");
  const { secret: _secret, ...safe } = row[0];
  return safe;
}

export async function toggleWebhookEndpoint(id: number, enabled: boolean) {
  const db = await getDb();
  if (!db || id === 0) return { id, enabled };
  await db.update(webhookEndpoints).set({ enabled }).where(eq(webhookEndpoints.id, id));
  return { id, enabled };
}

export async function deleteWebhookEndpoint(id: number) {
  const db = await getDb();
  if (!db || id === 0) return { success: true };
  await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, id));
  return { success: true };
}

function matchesEvent(endpointEventTypes: string, eventType: WebhookEventType) {
  return endpointEventTypes.split(",").map(value => value.trim()).some(pattern => pattern === "*" || pattern === eventType || (pattern.endsWith(".*") && eventType.startsWith(pattern.slice(0, -1))));
}

function signPayload(secret: string, timestamp: string, body: string) {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

async function deliverToEndpoint(endpoint: typeof webhookEndpoints.$inferSelect, eventType: WebhookEventType, envelope: Record<string, unknown>) {
  const db = await getDb();
  const body = JSON.stringify(envelope);
  const createdAt = new Date();
  if (!db) return { status: "delivered" as const, responseStatus: 200, attempts: 1 };
  const inserted = await db.insert(webhookDeliveries).values({ endpointId: endpoint.id, eventType, payload: body, status: "pending", attempts: 0, createdAt });
  const deliveryId = Number(inserted[0]?.insertId ?? 0);
  const timestamp = String(Math.floor(Date.now() / 1000));
  try {
    const response = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "user-agent": "VisitorSignal/0.1",
        "x-visitor-signal-event": eventType,
        "x-visitor-signal-timestamp": timestamp,
        "x-visitor-signal-signature": `sha256=${signPayload(endpoint.secret, timestamp, body)}`,
      },
      body,
      signal: AbortSignal.timeout(8000),
    });
    const responseBody = (await response.text()).slice(0, 1000);
    const success = response.status >= 200 && response.status < 300;
    const nextAttemptAt = success ? null : new Date(Date.now() + 30_000);
    await db.update(webhookDeliveries).set({ status: success ? "delivered" : "failed", attempts: 1, responseStatus: response.status, responseBody, nextAttemptAt, deliveredAt: success ? new Date() : null }).where(eq(webhookDeliveries.id, deliveryId));
    await db.update(webhookEndpoints).set({ lastDeliveryAt: new Date(), lastStatus: response.status, failureCount: success ? 0 : endpoint.failureCount + 1 }).where(eq(webhookEndpoints.id, endpoint.id));
    return { status: success ? "delivered" as const : "failed" as const, responseStatus: response.status, attempts: 1 };
  } catch (error) {
    const responseBody = error instanceof Error ? error.message.slice(0, 1000) : "Webhook request failed";
    await db.update(webhookDeliveries).set({ status: "failed", attempts: 1, responseBody, nextAttemptAt: new Date(Date.now() + 30_000) }).where(eq(webhookDeliveries.id, deliveryId));
    await db.update(webhookEndpoints).set({ lastDeliveryAt: new Date(), lastStatus: 0, failureCount: endpoint.failureCount + 1 }).where(eq(webhookEndpoints.id, endpoint.id));
    return { status: "failed" as const, responseStatus: 0, attempts: 1 };
  }
}

export async function dispatchWebhookEvent(eventType: WebhookEventType, data: Record<string, unknown>) {
  const db = await getDb();
  if (!db) return { attempted: 0, delivered: 0, failed: 0 };
  const endpoints = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.enabled, true));
  const eligible = endpoints.filter(endpoint => matchesEvent(endpoint.eventTypes, eventType));
  const envelope = { id: crypto.randomUUID(), type: eventType, occurredAt: new Date().toISOString(), source: "visitor-signal", schemaVersion: "1.0", data };
  const results = await Promise.all(eligible.map(endpoint => deliverToEndpoint(endpoint, eventType, envelope)));
  return { attempted: results.length, delivered: results.filter(result => result.status === "delivered").length, failed: results.filter(result => result.status === "failed").length };
}

export async function retryDueWebhookDeliveries(limit = 5) {
  const db = await getDb();
  if (!db) return { attempted: 0 };
  const due = await db.select().from(webhookDeliveries).where(and(eq(webhookDeliveries.status, "failed"), lte(webhookDeliveries.nextAttemptAt, new Date()))).orderBy(asc(webhookDeliveries.nextAttemptAt)).limit(limit);
  let attempted = 0;
  for (const delivery of due) {
    const endpoint = await db.select().from(webhookEndpoints).where(and(eq(webhookEndpoints.id, delivery.endpointId), eq(webhookEndpoints.enabled, true))).limit(1);
    if (!endpoint[0]) continue;
    attempted += 1;
    const body = JSON.parse(delivery.payload) as Record<string, unknown>;
    await deliverToEndpoint(endpoint[0], delivery.eventType as WebhookEventType, body);
  }
  return { attempted };
}

export async function testWebhookEndpoint(id: number) {
  const db = await getDb();
  if (!db || id === 0) return { status: "delivered" as const, responseStatus: 200, attempts: 1 };
  const endpoint = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id)).limit(1);
  if (!endpoint[0]) throw new Error("Webhook endpoint not found");
  return deliverToEndpoint(endpoint[0], "event.recorded", { id: crypto.randomUUID(), type: "event.recorded", occurredAt: new Date().toISOString(), source: "visitor-signal", schemaVersion: "1.0", data: { test: true, message: "Visitor Signal test delivery" } });
}
