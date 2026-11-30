import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { events, pageViews, sessions, trackingSites, visitors } from "../drizzle/schema";
import { getDb } from "./db";
import { classifyChannel } from "./lib/channel";
import { dispatchWebhookEvent } from "./webhooks";

export type TrackingPayload = {
  siteKey: string;
  anonymousId: string;
  sessionKey: string;
  url: string;
  path: string;
  title?: string;
  referrer?: string;
  event?: { name: string; category?: string; properties?: Record<string, unknown> };
  type?: "pageview" | "event" | "heartbeat";
  durationSeconds?: number;
  scrollDepth?: number;
  deviceType?: string;
  browser?: string;
  os?: string;
  country?: string;
  city?: string;
};

export type IngestMeta = { origin?: string | null };

/** The Origin of a browser request must belong to the site's registered domain (or a subdomain of it). */
export function originAllowed(origin: string | null | undefined, domain: string | null | undefined) {
  if (!domain) return true;
  if (!origin) return true; // non-browser / server-side senders still need a valid site key
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  const allowed = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  const bare = host.replace(/^www\./, "");
  return bare === allowed || bare.endsWith(`.${allowed}`);
}

function isDuplicateKey(error: unknown) {
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    if ((current as { code?: string }).code === "ER_DUP_ENTRY") return true;
  }
  return false;
}

const clip = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined);

export async function ingestTracking(payload: TrackingPayload, meta: IngestMeta = {}) {
  const db = await getDb();
  if (!db) return { accepted: true, persisted: false };

  const [site] = await db.select().from(trackingSites).where(eq(trackingSites.siteKey, payload.siteKey)).limit(1);
  if (!site) throw new TRPCError({ code: "NOT_FOUND", message: "Unknown site key. Register the site under Settings first." });
  if (!originAllowed(meta.origin, site.domain)) throw new TRPCError({ code: "FORBIDDEN", message: "Origin is not allowed for this site key" });

  const now = new Date();
  const type = payload.type ?? "pageview";

  await db.insert(visitors).values({ anonymousId: payload.anonymousId, firstSeenAt: now, lastSeenAt: now }).onDuplicateKeyUpdate({ set: { lastSeenAt: now } });
  const [visitor] = await db.select().from(visitors).where(eq(visitors.anonymousId, payload.anonymousId)).limit(1);
  if (!visitor) return { accepted: true, persisted: false };

  // Create the session on first sight. A duplicate key means another hit already
  // created it (mysql2 reports "found rows", so affectedRows can't tell us).
  let isNewSession = false;
  const [existing] = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.sessionKey, payload.sessionKey)).limit(1);
  if (!existing) {
    try {
      await db.insert(sessions).values({
        visitorId: visitor.id,
        siteId: site.id,
        sessionKey: payload.sessionKey,
        entryPage: payload.path,
        exitPage: payload.path,
        deviceType: payload.deviceType,
        browser: payload.browser,
        os: payload.os,
        country: payload.country,
        city: payload.city,
        landingReferrer: payload.referrer?.slice(0, 512),
        channel: classifyChannel(payload.url, payload.referrer),
        startedAt: now,
        endedAt: now,
      });
      isNewSession = true;
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
    }
  }

  const [session] = await db.select().from(sessions).where(eq(sessions.sessionKey, payload.sessionKey)).limit(1);
  if (!session) return { accepted: true, persisted: false };
  if (session.visitorId !== visitor.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Session belongs to a different visitor" });

  const visitorUpdates: Record<string, unknown> = { lastSeenAt: now };
  if (isNewSession) visitorUpdates.totalSessions = sql`${visitors.totalSessions} + 1`;

  // Every hit extends the session; duration is measured server-side (first → last hit).
  const sessionUpdates: Record<string, unknown> = {
    endedAt: now,
    isActive: true,
    durationSeconds: sql`GREATEST(${sessions.durationSeconds}, ${Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000))})`,
  };

  if (type === "pageview") {
    await db.insert(pageViews).values({
      sessionId: session.id,
      visitorId: visitor.id,
      url: payload.url,
      path: payload.path,
      title: payload.title,
      referrer: payload.referrer,
      viewedAt: now,
      durationSeconds: payload.durationSeconds ?? 0,
      scrollDepth: payload.scrollDepth ?? 0,
      isEntry: isNewSession || session.pageViews === 0,
    });
    sessionUpdates.pageViews = sql`${sessions.pageViews} + 1`;
    sessionUpdates.exitPage = payload.path;
    visitorUpdates.totalPageViews = sql`${visitors.totalPageViews} + 1`;
  }

  if (type === "heartbeat") {
    // Attribute engagement to the most recent view of this path in this session.
    const [latest] = await db
      .select({ id: pageViews.id })
      .from(pageViews)
      .where(and(eq(pageViews.sessionId, session.id), eq(pageViews.path, payload.path)))
      .orderBy(desc(pageViews.id))
      .limit(1);
    if (latest) {
      await db.update(pageViews).set({
        durationSeconds: sql`GREATEST(${pageViews.durationSeconds}, ${payload.durationSeconds ?? 0})`,
        scrollDepth: sql`GREATEST(${pageViews.scrollDepth}, ${payload.scrollDepth ?? 0})`,
      }).where(eq(pageViews.id, latest.id));
    }
  }

  if (type === "event" && payload.event) {
    const category = payload.event.category ?? "custom";
    await db.insert(events).values({
      sessionId: session.id,
      visitorId: visitor.id,
      name: payload.event.name,
      category,
      path: payload.path,
      properties: JSON.stringify(payload.event.properties ?? {}),
      occurredAt: now,
    });
    sessionUpdates.events = sql`${sessions.events} + 1`;
    visitorUpdates.totalEvents = sql`${visitors.totalEvents} + 1`;

    if (category === "identity") {
      const props = payload.event.properties ?? {};
      const email = clip(props.email, 320);
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) visitorUpdates.email = email.toLowerCase();
      const name = clip(props.name, 160);
      if (name) visitorUpdates.name = name;
      const company = clip(props.company, 160);
      if (company) visitorUpdates.company = company;
    }
  }

  if (type === "heartbeat") {
    // Session duration = max(server-measured first→last hit, summed engaged time on its pages).
    sessionUpdates.durationSeconds = sql`GREATEST(${sessions.durationSeconds}, ${Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000))}, (SELECT COALESCE(SUM(pv.durationSeconds), 0) FROM page_views pv WHERE pv.sessionId = ${session.id}))`;
  }
  await db.update(sessions).set(sessionUpdates).where(eq(sessions.id, session.id));
  await db.update(visitors).set(visitorUpdates).where(eq(visitors.id, visitor.id));

  const baseData = {
    siteKey: payload.siteKey,
    anonymousId: payload.anonymousId,
    sessionKey: payload.sessionKey,
    path: payload.path,
    url: payload.url,
    title: payload.title,
    referrer: payload.referrer,
    channel: session.channel,
    occurredAt: now.toISOString(),
  };
  if (type === "pageview") {
    void dispatchWebhookEvent("pageview.recorded", baseData).catch(error => console.warn("[Webhook] pageview dispatch failed", error));
  }
  if (type === "event" && payload.event) {
    void dispatchWebhookEvent("event.recorded", { ...baseData, name: payload.event.name, category: payload.event.category ?? "custom", properties: payload.event.properties ?? {} }).catch(error => console.warn("[Webhook] event dispatch failed", error));
  }
  return { accepted: true, persisted: true };
}
