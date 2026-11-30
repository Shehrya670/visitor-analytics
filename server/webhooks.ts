import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, isNotNull, lte, sql } from "drizzle-orm";
import { webhookDeliveries, webhookEndpoints } from "../drizzle/schema";
import { getDb } from "./db";
import { assertSafeOutboundUrl, UnsafeUrlError } from "./lib/urlSafety";
import { openSecret, sealSecret } from "./lib/secretBox";

export type WebhookEventType = "pageview.recorded" | "event.recorded";

/** Total delivery attempts before a delivery is abandoned (status failed, no next attempt). */
export const MAX_ATTEMPTS = 6;
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 60 * 60_000;

export function backoffMs(attempts: number) {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
}

type EndpointInput = { name: string; url: string; secret: string; eventTypes: string };
type Endpoint = typeof webhookEndpoints.$inferSelect;

const SAMPLE_ENDPOINT = {
  id: 0,
  name: "Sample CRM bridge",
  url: "https://crm.example.com/hooks/visitor-signal",
  eventTypes: "pageview.*,event.*",
  enabled: true,
  lastDeliveryAt: new Date(Date.now() - 42_000),
  lastStatus: 200,
  failureCount: 0,
  createdAt: new Date(Date.now() - 8 * 86400_000),
  updatedAt: new Date(Date.now() - 42_000),
};

const SAMPLE_DELIVERIES = [
  { id: 1, endpointId: 0, eventType: "event.recorded", status: "delivered" as const, attempts: 1, responseStatus: 200, responseBody: "accepted", nextAttemptAt: null, deliveredAt: new Date(Date.now() - 42_000), createdAt: new Date(Date.now() - 42_000) },
  { id: 2, endpointId: 0, eventType: "pageview.recorded", status: "delivered" as const, attempts: 1, responseStatus: 200, responseBody: "accepted", nextAttemptAt: null, deliveredAt: new Date(Date.now() - 98_000), createdAt: new Date(Date.now() - 98_000) },
  { id: 3, endpointId: 0, eventType: "event.recorded", status: "failed" as const, attempts: 2, responseStatus: 503, responseBody: "upstream unavailable", nextAttemptAt: new Date(Date.now() + 18_000), deliveredAt: null, createdAt: new Date(Date.now() - 140_000) },
];

export async function listWebhookEndpoints() {
  const db = await getDb();
  if (!db) return { isSample: true, endpoints: [SAMPLE_ENDPOINT] };
  const rows = await db.select().from(webhookEndpoints).orderBy(desc(webhookEndpoints.createdAt));
  return { isSample: false, endpoints: rows.map(({ secret: _secret, ...safe }) => safe) };
}

export async function listWebhookDeliveries(limit = 20) {
  const db = await getDb();
  if (!db) return { isSample: true, deliveries: SAMPLE_DELIVERIES, stats: { delivered24h: 412, failed24h: 3, pendingRetries: 1 } };
  const since = new Date(Date.now() - 86400_000);
  const [deliveries, stats] = await Promise.all([
    db.select({
      id: webhookDeliveries.id,
      endpointId: webhookDeliveries.endpointId,
      eventType: webhookDeliveries.eventType,
      status: webhookDeliveries.status,
      attempts: webhookDeliveries.attempts,
      responseStatus: webhookDeliveries.responseStatus,
      responseBody: webhookDeliveries.responseBody,
      nextAttemptAt: webhookDeliveries.nextAttemptAt,
      deliveredAt: webhookDeliveries.deliveredAt,
      createdAt: webhookDeliveries.createdAt,
    }).from(webhookDeliveries).orderBy(desc(webhookDeliveries.createdAt)).limit(limit),
    db.select({
      delivered: sql<string>`SUM(CASE WHEN ${webhookDeliveries.status} = 'delivered' AND ${webhookDeliveries.createdAt} >= ${since} THEN 1 ELSE 0 END)`,
      failed: sql<string>`SUM(CASE WHEN ${webhookDeliveries.status} = 'failed' AND ${webhookDeliveries.createdAt} >= ${since} THEN 1 ELSE 0 END)`,
      pending: sql<string>`SUM(CASE WHEN ${webhookDeliveries.status} = 'failed' AND ${webhookDeliveries.nextAttemptAt} IS NOT NULL THEN 1 ELSE 0 END)`,
    }).from(webhookDeliveries),
  ]);
  return {
    isSample: false,
    deliveries,
    stats: { delivered24h: Number(stats[0]?.delivered ?? 0), failed24h: Number(stats[0]?.failed ?? 0), pendingRetries: Number(stats[0]?.pending ?? 0) },
  };
}

async function assertSafe(url: string) {
  try {
    await assertSafeOutboundUrl(url);
  } catch (error) {
    if (error instanceof UnsafeUrlError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
    throw error;
  }
}

export async function createWebhookEndpoint(input: EndpointInput) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to add destinations" });
  await assertSafe(input.url);
  const result = await db.insert(webhookEndpoints).values({ ...input, secret: sealSecret(input.secret) });
  const id = Number((result as unknown as [{ insertId?: number }])[0]?.insertId ?? 0);
  const [row] = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id)).limit(1);
  if (!row) throw new Error("Webhook endpoint could not be created");
  const { secret: _secret, ...safe } = row;
  return safe;
}

export async function toggleWebhookEndpoint(id: number, enabled: boolean) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to manage destinations" });
  await db.update(webhookEndpoints).set({ enabled }).where(eq(webhookEndpoints.id, id));
  return { id, enabled };
}

export async function deleteWebhookEndpoint(id: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to manage destinations" });
  await db.delete(webhookDeliveries).where(eq(webhookDeliveries.endpointId, id));
  await db.delete(webhookEndpoints).where(eq(webhookEndpoints.id, id));
  return { success: true };
}

export function matchesEvent(endpointEventTypes: string, eventType: string) {
  return endpointEventTypes
    .split(",")
    .map(value => value.trim())
    .some(pattern => pattern === "*" || pattern === eventType || (pattern.endsWith(".*") && eventType.startsWith(pattern.slice(0, -1))));
}

export function signPayload(secret: string, timestamp: string, body: string) {
  return crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

type AttemptResult = { status: "delivered" | "failed"; responseStatus: number; attempts: number };

/**
 * Sends one attempt for an existing delivery row and records the outcome on
 * that same row: attempts += 1, exponential backoff, abandoned after MAX_ATTEMPTS.
 */
async function attemptDelivery(endpoint: Endpoint, delivery: { id: number; eventType: string; payload: string; attempts: number }): Promise<AttemptResult> {
  const db = await getDb();
  if (!db) return { status: "failed", responseStatus: 0, attempts: delivery.attempts };
  const attempts = delivery.attempts + 1;
  const timestamp = String(Math.floor(Date.now() / 1000));
  let responseStatus = 0;
  let responseBody = "";
  try {
    await assertSafeOutboundUrl(endpoint.url);
    const response = await fetch(endpoint.url, {
      method: "POST",
      redirect: "manual",
      headers: {
        "content-type": "application/json",
        "user-agent": "VisitorSignal/1.0",
        "x-visitor-signal-event": delivery.eventType,
        "x-visitor-signal-timestamp": timestamp,
        "x-visitor-signal-delivery": String(delivery.id),
        "x-visitor-signal-signature": `sha256=${signPayload(openSecret(endpoint.secret), timestamp, delivery.payload)}`,
      },
      body: delivery.payload,
      signal: AbortSignal.timeout(8000),
    });
    responseStatus = response.status;
    responseBody = (await response.text().catch(() => "")).slice(0, 1000);
  } catch (error) {
    responseBody = (error instanceof Error ? error.message : "Webhook request failed").slice(0, 1000);
  }

  const success = responseStatus >= 200 && responseStatus < 300;
  const exhausted = !success && attempts >= MAX_ATTEMPTS;
  await db.update(webhookDeliveries).set({
    status: success ? "delivered" : "failed",
    attempts,
    responseStatus: responseStatus || null,
    responseBody: exhausted ? `Gave up after ${attempts} attempts. Last error: ${responseBody}`.slice(0, 1000) : responseBody,
    nextAttemptAt: success || exhausted ? null : new Date(Date.now() + backoffMs(attempts)),
    deliveredAt: success ? new Date() : null,
  }).where(eq(webhookDeliveries.id, delivery.id));
  await db.update(webhookEndpoints).set({
    lastDeliveryAt: new Date(),
    lastStatus: responseStatus,
    failureCount: success ? 0 : sql`${webhookEndpoints.failureCount} + 1`,
  }).where(eq(webhookEndpoints.id, endpoint.id));
  return { status: success ? "delivered" : "failed", responseStatus, attempts };
}

async function enqueueAndSend(endpoint: Endpoint, eventType: string, envelope: Record<string, unknown>) {
  const db = await getDb();
  if (!db) return { status: "failed" as const, responseStatus: 0, attempts: 0 };
  const payload = JSON.stringify(envelope);
  const inserted = await db.insert(webhookDeliveries).values({ endpointId: endpoint.id, eventType, payload, status: "pending", attempts: 0 });
  const id = Number((inserted as unknown as [{ insertId?: number }])[0]?.insertId ?? 0);
  return attemptDelivery(endpoint, { id, eventType, payload, attempts: 0 });
}

const envelopeFor = (eventType: string, data: Record<string, unknown>) => ({
  id: crypto.randomUUID(),
  type: eventType,
  occurredAt: new Date().toISOString(),
  source: "visitor-signal",
  schemaVersion: "1.0",
  data,
});

export async function dispatchWebhookEvent(eventType: WebhookEventType, data: Record<string, unknown>) {
  const db = await getDb();
  if (!db) return { attempted: 0, delivered: 0, failed: 0 };
  const endpoints = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.enabled, true));
  const eligible = endpoints.filter(endpoint => matchesEvent(endpoint.eventTypes, eventType));
  const envelope = envelopeFor(eventType, data);
  const results = await Promise.all(eligible.map(endpoint => enqueueAndSend(endpoint, eventType, envelope)));
  return {
    attempted: results.length,
    delivered: results.filter(result => result.status === "delivered").length,
    failed: results.filter(result => result.status === "failed").length,
  };
}

let retryInFlight = false;

/** Re-attempts failed deliveries whose backoff has elapsed. Safe to call on an interval. */
export async function retryDueWebhookDeliveries(limit = 25) {
  const db = await getDb();
  if (!db || retryInFlight) return { attempted: 0, delivered: 0 };
  retryInFlight = true;
  try {
    const due = await db
      .select({ delivery: webhookDeliveries, endpoint: webhookEndpoints })
      .from(webhookDeliveries)
      .innerJoin(webhookEndpoints, eq(webhookEndpoints.id, webhookDeliveries.endpointId))
      .where(and(eq(webhookDeliveries.status, "failed"), isNotNull(webhookDeliveries.nextAttemptAt), lte(webhookDeliveries.nextAttemptAt, new Date()), eq(webhookEndpoints.enabled, true)))
      .orderBy(asc(webhookDeliveries.nextAttemptAt))
      .limit(limit);
    let delivered = 0;
    for (const { delivery, endpoint } of due) {
      const result = await attemptDelivery(endpoint, delivery);
      if (result.status === "delivered") delivered += 1;
    }
    return { attempted: due.length, delivered };
  } finally {
    retryInFlight = false;
  }
}

export function startWebhookRetryLoop(intervalMs = 30_000) {
  const timer = setInterval(() => {
    retryDueWebhookDeliveries().catch(error => console.warn("[Webhook] retry loop failed", error));
  }, intervalMs);
  timer.unref?.();
  return timer;
}

export async function testWebhookEndpoint(id: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to send test deliveries" });
  const [endpoint] = await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, id)).limit(1);
  if (!endpoint) throw new TRPCError({ code: "NOT_FOUND", message: "Webhook endpoint not found" });
  return enqueueAndSend(endpoint, "event.recorded", envelopeFor("event.recorded", { test: true, message: "Visitor Signal test delivery" }));
}
