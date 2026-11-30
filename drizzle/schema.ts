import {
  boolean,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const trackingSites = mysqlTable(
  "tracking_sites",
  {
    id: int("id").autoincrement().primaryKey(),
    siteKey: varchar("siteKey", { length: 128 }).notNull().unique(),
    name: varchar("name", { length: 160 }).notNull(),
    domain: varchar("domain", { length: 255 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ siteKeyIdx: index("tracking_sites_site_key_idx").on(table.siteKey) }),
);

export const visitors = mysqlTable(
  "visitors",
  {
    id: int("id").autoincrement().primaryKey(),
    anonymousId: varchar("anonymousId", { length: 128 }).notNull().unique(),
    email: varchar("email", { length: 320 }),
    name: varchar("name", { length: 160 }),
    company: varchar("company", { length: 160 }),
    firstSeenAt: timestamp("firstSeenAt").defaultNow().notNull(),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
    totalSessions: int("totalSessions").default(0).notNull(),
    totalPageViews: int("totalPageViews").default(0).notNull(),
    totalEvents: int("totalEvents").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({
    lastSeenIdx: index("visitors_last_seen_idx").on(table.lastSeenAt),
    firstSeenIdx: index("visitors_first_seen_idx").on(table.firstSeenAt),
  }),
);

export const sessions = mysqlTable(
  "sessions",
  {
    id: int("id").autoincrement().primaryKey(),
    visitorId: int("visitorId").notNull(),
    siteId: int("siteId"),
    sessionKey: varchar("sessionKey", { length: 160 }).notNull().unique(),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
    endedAt: timestamp("endedAt"),
    durationSeconds: int("durationSeconds").default(0).notNull(),
    pageViews: int("pageViews").default(0).notNull(),
    events: int("events").default(0).notNull(),
    entryPage: varchar("entryPage", { length: 512 }),
    exitPage: varchar("exitPage", { length: 512 }),
    deviceType: varchar("deviceType", { length: 64 }),
    browser: varchar("browser", { length: 80 }),
    os: varchar("os", { length: 80 }),
    country: varchar("country", { length: 80 }),
    city: varchar("city", { length: 120 }),
    landingReferrer: varchar("landingReferrer", { length: 512 }),
    /** Marketing channel attributed at session start (see server/lib/channel.ts). */
    channel: varchar("channel", { length: 32 }).default("Direct").notNull(),
    isActive: boolean("isActive").default(true).notNull(),
  },
  table => ({
    visitorIdx: index("sessions_visitor_idx").on(table.visitorId),
    startedIdx: index("sessions_started_idx").on(table.startedAt),
    siteIdx: index("sessions_site_idx").on(table.siteId),
  }),
);

export const pageViews = mysqlTable(
  "page_views",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    visitorId: int("visitorId").notNull(),
    url: varchar("url", { length: 1024 }).notNull(),
    path: varchar("path", { length: 512 }).notNull(),
    title: varchar("title", { length: 255 }),
    referrer: varchar("referrer", { length: 1024 }),
    viewedAt: timestamp("viewedAt").defaultNow().notNull(),
    durationSeconds: int("durationSeconds").default(0).notNull(),
    scrollDepth: int("scrollDepth").default(0).notNull(),
    isEntry: boolean("isEntry").default(false).notNull(),
    isExit: boolean("isExit").default(false).notNull(),
  },
  table => ({
    viewedAtIdx: index("page_views_viewed_at_idx").on(table.viewedAt),
    sessionIdx: index("page_views_session_idx").on(table.sessionId),
    visitorIdx: index("page_views_visitor_idx").on(table.visitorId),
  }),
);

export const events = mysqlTable(
  "events",
  {
    id: int("id").autoincrement().primaryKey(),
    sessionId: int("sessionId").notNull(),
    visitorId: int("visitorId").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    category: varchar("category", { length: 80 }).default("custom").notNull(),
    path: varchar("path", { length: 512 }),
    properties: text("properties"),
    occurredAt: timestamp("occurredAt").defaultNow().notNull(),
  },
  table => ({
    occurredAtIdx: index("events_occurred_at_idx").on(table.occurredAt),
    sessionIdx: index("events_session_idx").on(table.sessionId),
    visitorIdx: index("events_visitor_idx").on(table.visitorId),
  }),
);

export const webhookEndpoints = mysqlTable(
  "webhook_endpoints",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 160 }).notNull(),
    url: varchar("url", { length: 1024 }).notNull(),
    secret: varchar("secret", { length: 255 }).notNull(),
    eventTypes: varchar("eventTypes", { length: 512 }).default("visitor.*,event.*").notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    lastDeliveryAt: timestamp("lastDeliveryAt"),
    lastStatus: int("lastStatus"),
    failureCount: int("failureCount").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  table => ({ enabledIdx: index("webhook_endpoints_enabled_idx").on(table.enabled) }),
);

export const webhookDeliveries = mysqlTable(
  "webhook_deliveries",
  {
    id: int("id").autoincrement().primaryKey(),
    endpointId: int("endpointId").notNull(),
    eventType: varchar("eventType", { length: 120 }).notNull(),
    payload: text("payload").notNull(),
    status: mysqlEnum("status", ["pending", "delivered", "failed"]).default("pending").notNull(),
    attempts: int("attempts").default(0).notNull(),
    responseStatus: int("responseStatus"),
    responseBody: text("responseBody"),
    nextAttemptAt: timestamp("nextAttemptAt"),
    deliveredAt: timestamp("deliveredAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => ({ deliveryIdx: index("webhook_deliveries_status_idx").on(table.status, table.nextAttemptAt) }),
);

export const insights = mysqlTable(
  "insights",
  {
    id: int("id").autoincrement().primaryKey(),
    kind: varchar("kind", { length: 80 }).notNull(),
    severity: mysqlEnum("severity", ["info", "watch", "critical"]).default("info").notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    summary: text("summary").notNull(),
    evidence: text("evidence").notNull(),
    recommendation: text("recommendation").notNull(),
    model: varchar("model", { length: 120 }),
    generatedAt: timestamp("generatedAt").defaultNow().notNull(),
    expiresAt: timestamp("expiresAt"),
  },
  table => ({ generatedIdx: index("insights_generated_idx").on(table.generatedAt) }),
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type Visitor = typeof visitors.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type PageView = typeof pageViews.$inferSelect;
export type Event = typeof events.$inferSelect;
export type TrackingSite = typeof trackingSites.$inferSelect;
export type WebhookEndpoint = typeof webhookEndpoints.$inferSelect;
export type WebhookDelivery = typeof webhookDeliveries.$inferSelect;
export type Insight = typeof insights.$inferSelect;
