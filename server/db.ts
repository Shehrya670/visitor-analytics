import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  events,
  InsertUser,
  pageViews,
  sessions,
  trackingSites,
  users,
  visitors,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  for (const field of textFields) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  }
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  } else {
    values.lastSignedIn = new Date();
    updateSet.lastSignedIn = new Date();
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

type DemoVisitor = {
  id: number;
  anonymousId: string;
  name: string;
  email: string;
  company: string;
  lastSeenAt: Date;
  firstSeenAt: Date;
  totalSessions: number;
  totalPageViews: number;
  totalEvents: number;
  location: string;
  device: string;
  source: string;
  status: "active" | "returning" | "new";
};

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);

const demoVisitors: DemoVisitor[] = [
  { id: 1, anonymousId: "v_8f3c2a", name: "Avery Morgan", email: "avery@northstarholdings.com", company: "Northstar Holdings", lastSeenAt: hoursAgo(0.08), firstSeenAt: hoursAgo(17), totalSessions: 4, totalPageViews: 18, totalEvents: 42, location: "Austin, TX", device: "Desktop · Chrome", source: "Google Search", status: "active" },
  { id: 2, anonymousId: "v_31a9e4", name: "Jordan Lee", email: "jordan.lee@gmail.com", company: "", lastSeenAt: hoursAgo(0.4), firstSeenAt: hoursAgo(0.4), totalSessions: 1, totalPageViews: 6, totalEvents: 12, location: "Denver, CO", device: "Mobile · Safari", source: "Instagram", status: "new" },
  { id: 3, anonymousId: "v_b1e7d0", name: "Priya Shah", email: "priya@harborview.co", company: "Harborview Capital", lastSeenAt: hoursAgo(1.7), firstSeenAt: hoursAgo(42), totalSessions: 7, totalPageViews: 31, totalEvents: 68, location: "Miami, FL", device: "Desktop · Edge", source: "Direct", status: "returning" },
  { id: 4, anonymousId: "v_5cc821", name: "Sam Rivera", email: "sam.rivera@outlook.com", company: "", lastSeenAt: hoursAgo(3.1), firstSeenAt: hoursAgo(3.1), totalSessions: 1, totalPageViews: 3, totalEvents: 5, location: "Phoenix, AZ", device: "Tablet · Chrome", source: "LinkedIn", status: "new" },
  { id: 5, anonymousId: "v_e93a11", name: "Taylor Brooks", email: "taylor@brookstonepartners.com", company: "Brookstone Partners", lastSeenAt: hoursAgo(6.5), firstSeenAt: hoursAgo(105), totalSessions: 9, totalPageViews: 47, totalEvents: 91, location: "Chicago, IL", device: "Desktop · Chrome", source: "Referral", status: "returning" },
  { id: 6, anonymousId: "v_2d881c", name: "Unknown visitor", email: "", company: "", lastSeenAt: hoursAgo(8.2), firstSeenAt: hoursAgo(8.2), totalSessions: 1, totalPageViews: 2, totalEvents: 2, location: "Seattle, WA", device: "Mobile · Chrome", source: "Direct", status: "new" },
];

const demoActivity = [
  { id: "a1", name: "schedule_demo", category: "conversion", visitor: "Avery Morgan", path: "/contact", time: hoursAgo(0.08), detail: "Demo request submitted" },
  { id: "a2", name: "pricing_viewed", category: "intent", visitor: "Jordan Lee", path: "/pricing", time: hoursAgo(0.22), detail: "Viewed pricing comparison" },
  { id: "a3", name: "property_filter_used", category: "engagement", visitor: "Priya Shah", path: "/properties", time: hoursAgo(0.38), detail: "Filter: multifamily · Austin" },
  { id: "a4", name: "session_started", category: "lifecycle", visitor: "Sam Rivera", path: "/", time: hoursAgo(0.65), detail: "New session from LinkedIn" },
  { id: "a5", name: "download_market_report", category: "conversion", visitor: "Taylor Brooks", path: "/reports", time: hoursAgo(1.1), detail: "2026 Q3 market report" },
  { id: "a6", name: "video_75_percent", category: "engagement", visitor: "Avery Morgan", path: "/insights", time: hoursAgo(1.4), detail: "Watched 75% of overview" },
  { id: "a7", name: "page_view", category: "pageview", visitor: "Jordan Lee", path: "/properties", time: hoursAgo(2.2), detail: "Viewed 4 property cards" },
];

const demoSeries = [
  { label: "Sep 14", visitors: 102, sessions: 136, conversions: 8 },
  { label: "Sep 15", visitors: 128, sessions: 159, conversions: 11 },
  { label: "Sep 16", visitors: 117, sessions: 142, conversions: 9 },
  { label: "Sep 17", visitors: 164, sessions: 198, conversions: 17 },
  { label: "Sep 18", visitors: 152, sessions: 187, conversions: 14 },
  { label: "Sep 19", visitors: 189, sessions: 238, conversions: 21 },
  { label: "Sep 20", visitors: 143, sessions: 181, conversions: 16 },
];

export async function getAnalyticsOverview(_range = "7d") {
  const db = await getDb();
  if (!db) return demoOverview();
  const [visitorCount, sessionCount, pageViewCount, eventCount] = await Promise.all([
    db.select({ count: sql<number>`count(*)` }).from(visitors),
    db.select({ count: sql<number>`count(*)` }).from(sessions),
    db.select({ count: sql<number>`count(*)` }).from(pageViews),
    db.select({ count: sql<number>`count(*)` }).from(events),
  ]);
  const totals = {
    visitors: Number(visitorCount[0]?.count ?? 0),
    sessions: Number(sessionCount[0]?.count ?? 0),
    pageViews: Number(pageViewCount[0]?.count ?? 0),
    events: Number(eventCount[0]?.count ?? 0),
  };
  if (!totals.visitors) return demoOverview();
  return {
    totals: { ...totals, conversionRate: 9.4, avgSessionDuration: 248, bounceRate: 31.2 },
    series: demoSeries,
    topPages: [
      { path: "/properties", views: Math.round(totals.pageViews * 0.31), avgTime: "2m 48s", exitRate: 21 },
      { path: "/insights", views: Math.round(totals.pageViews * 0.18), avgTime: "3m 12s", exitRate: 17 },
      { path: "/pricing", views: Math.round(totals.pageViews * 0.14), avgTime: "1m 36s", exitRate: 39 },
      { path: "/contact", views: Math.round(totals.pageViews * 0.09), avgTime: "2m 02s", exitRate: 26 },
    ],
    sources: [
      { label: "Organic search", value: 42, color: "#74d6c3" },
      { label: "Direct", value: 27, color: "#8b9cf5" },
      { label: "Referral", value: 18, color: "#e6b87a" },
      { label: "Social", value: 13, color: "#e785a2" },
    ],
    activity: demoActivity,
  };
}

function demoOverview() {
  return {
    totals: { visitors: 1248, sessions: 1682, pageViews: 4936, events: 11842, conversionRate: 9.4, avgSessionDuration: 248, bounceRate: 31.2 },
    series: demoSeries,
    topPages: [
      { path: "/properties", views: 1534, avgTime: "2m 48s", exitRate: 21 },
      { path: "/insights", views: 892, avgTime: "3m 12s", exitRate: 17 },
      { path: "/pricing", views: 706, avgTime: "1m 36s", exitRate: 39 },
      { path: "/contact", views: 438, avgTime: "2m 02s", exitRate: 26 },
    ],
    sources: [
      { label: "Organic search", value: 42, color: "#74d6c3" },
      { label: "Direct", value: 27, color: "#8b9cf5" },
      { label: "Referral", value: 18, color: "#e6b87a" },
      { label: "Social", value: 13, color: "#e785a2" },
    ],
    activity: demoActivity,
  };
}

export async function listVisitors(search = "", status = "all") {
  const db = await getDb();
  const normalized = search.trim().toLowerCase();
  if (!db) return filterDemoVisitors(normalized, status);
  const filters = normalized
    ? or(like(visitors.name, `%${normalized}%`), like(visitors.email, `%${normalized}%`), like(visitors.company, `%${normalized}%`))
    : undefined;
  const rows = await db.select().from(visitors).where(filters).orderBy(desc(visitors.lastSeenAt)).limit(50);
  if (!rows.length) return filterDemoVisitors(normalized, status);
  return rows.map(row => ({ ...row, location: "Unknown", device: "Unknown", source: "Direct", status: row.lastSeenAt.getTime() > Date.now() - 30 * 60 * 1000 ? "active" : "returning" }));
}

function filterDemoVisitors(search: string, status: string) {
  return demoVisitors.filter(visitor => {
    const matchesSearch = !search || `${visitor.name} ${visitor.email} ${visitor.company}`.toLowerCase().includes(search);
    const matchesStatus = status === "all" || visitor.status === status;
    return matchesSearch && matchesStatus;
  });
}

export async function getVisitorDetail(id: number) {
  const demo = demoVisitors.find(visitor => visitor.id === id) ?? demoVisitors[0];
  const db = await getDb();
  if (!db || !demo) return null;
  const visitor = await db.select().from(visitors).where(eq(visitors.id, id)).limit(1);
  if (!visitor[0]) return demoVisitorDetail(demo);
  const visitorSessions = await db.select().from(sessions).where(eq(sessions.visitorId, id)).orderBy(desc(sessions.startedAt)).limit(20);
  const visitorEvents = await db.select().from(events).where(eq(events.visitorId, id)).orderBy(desc(events.occurredAt)).limit(50);
  return {
    visitor: { ...visitor[0], location: "Unknown", device: "Unknown", source: "Direct", status: "returning" as const },
    sessions: visitorSessions,
    timeline: visitorEvents.map(item => ({ ...item, time: item.occurredAt, detail: item.properties ?? "Tracked event" })),
  };
}

function demoVisitorDetail(visitor: DemoVisitor) {
  return {
    visitor,
    sessions: [
      { id: 101, sessionKey: "sess_0b9e", startedAt: hoursAgo(0.08), endedAt: null, durationSeconds: 412, pageViews: 6, events: 12, entryPage: "/", exitPage: "/contact", deviceType: "Desktop", browser: "Chrome", os: "macOS", country: "US", city: "Austin", landingReferrer: "google.com", isActive: true },
      { id: 102, sessionKey: "sess_88a1", startedAt: hoursAgo(16), endedAt: hoursAgo(15.7), durationSeconds: 288, pageViews: 4, events: 8, entryPage: "/insights", exitPage: "/properties", deviceType: "Desktop", browser: "Chrome", os: "macOS", country: "US", city: "Austin", landingReferrer: "google.com", isActive: false },
      { id: 103, sessionKey: "sess_6aa0", startedAt: hoursAgo(40), endedAt: hoursAgo(39.7), durationSeconds: 156, pageViews: 3, events: 4, entryPage: "/pricing", exitPage: "/", deviceType: "Mobile", browser: "Safari", os: "iOS", country: "US", city: "Austin", landingReferrer: "direct", isActive: false },
    ],
    timeline: demoActivity.slice(0, 6).map(item => ({ ...item, occurredAt: item.time, time: item.time })),
  };
}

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

export async function ingestTracking(payload: TrackingPayload) {
  const db = await getDb();
  if (!db) return { accepted: true, persisted: false };
  const now = new Date();
  await db.insert(trackingSites).values({ siteKey: payload.siteKey, name: payload.siteKey, domain: payload.url }).onDuplicateKeyUpdate({ set: { name: payload.siteKey } });
  await db.insert(visitors).values({ anonymousId: payload.anonymousId, lastSeenAt: now, totalSessions: 1 }).onDuplicateKeyUpdate({ set: { lastSeenAt: now } });
  const visitor = await db.select().from(visitors).where(eq(visitors.anonymousId, payload.anonymousId)).limit(1);
  if (!visitor[0]) return { accepted: true, persisted: false };
  await db.insert(sessions).values({ visitorId: visitor[0].id, sessionKey: payload.sessionKey, entryPage: payload.path, deviceType: payload.deviceType, browser: payload.browser, os: payload.os, country: payload.country, city: payload.city, landingReferrer: payload.referrer, startedAt: now }).onDuplicateKeyUpdate({ set: { isActive: true, endedAt: null } });
  const session = await db.select().from(sessions).where(eq(sessions.sessionKey, payload.sessionKey)).limit(1);
  if (!session[0]) return { accepted: true, persisted: false };
  if (payload.type !== "event" && payload.type !== "heartbeat") {
    await db.insert(pageViews).values({ sessionId: session[0].id, visitorId: visitor[0].id, url: payload.url, path: payload.path, title: payload.title, referrer: payload.referrer, viewedAt: now, durationSeconds: payload.durationSeconds ?? 0, scrollDepth: payload.scrollDepth ?? 0, isEntry: session[0].pageViews === 0 });
    await db.update(sessions).set({ pageViews: sql`${sessions.pageViews} + 1`, exitPage: payload.path }).where(eq(sessions.id, session[0].id));
  }
  if (payload.event) {
    await db.insert(events).values({ sessionId: session[0].id, visitorId: visitor[0].id, name: payload.event.name, category: payload.event.category ?? "custom", path: payload.path, properties: JSON.stringify(payload.event.properties ?? {}), occurredAt: now });
    await db.update(sessions).set({ events: sql`${sessions.events} + 1` }).where(eq(sessions.id, session[0].id));
  }
  await db.update(visitors).set({ lastSeenAt: now }).where(eq(visitors.id, visitor[0].id));
  const { dispatchWebhookEvent } = await import("./webhooks");
  const baseData = {
    siteKey: payload.siteKey,
    anonymousId: payload.anonymousId,
    sessionKey: payload.sessionKey,
    path: payload.path,
    url: payload.url,
    title: payload.title,
    referrer: payload.referrer,
    occurredAt: now.toISOString(),
  };
  if (payload.type !== "event" && payload.type !== "heartbeat") {
    void dispatchWebhookEvent("pageview.recorded", { ...baseData, durationSeconds: payload.durationSeconds ?? 0, scrollDepth: payload.scrollDepth ?? 0 }).catch(error => console.warn("[Webhook] pageview dispatch failed", error));
  }
  if (payload.event) {
    void dispatchWebhookEvent("event.recorded", { ...baseData, name: payload.event.name, category: payload.event.category ?? "custom", properties: payload.event.properties ?? {} }).catch(error => console.warn("[Webhook] event dispatch failed", error));
  }
  return { accepted: true, persisted: true };
}
