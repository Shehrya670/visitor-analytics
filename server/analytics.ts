import { sql, type SQL } from "drizzle-orm";
import { getDb } from "./db";
import { isSampleMode } from "./_core/trpc";
import * as sample from "./sampleData";

/* ------------------------------------------------------------------------ *
 * Metric definitions (kept in one place so the UI can quote them verbatim)
 *
 * - Window: a rolling window ending now, compared with the immediately
 *   preceding window of equal length.
 * - Visitors: distinct visitors with at least one session started in window.
 * - New visitors: visitors first seen inside the window.
 * - Bounce rate: share of sessions with ≤ 1 page view and no tracked event.
 * - Conversion rate: share of sessions with ≥ 1 event in category "conversion".
 * - Avg. session duration: max(server-measured first → last hit, summed
 *   engaged time reported by heartbeats), per session.
 * - Exit rate (page): sessions that ended on the page ÷ views of the page.
 * ------------------------------------------------------------------------ */

export type Range = "24h" | "7d" | "30d";

const RANGES: Record<Range, { unit: number; buckets: number; bucket: "hour" | "day" }> = {
  "24h": { unit: 3600, buckets: 24, bucket: "hour" },
  "7d": { unit: 86400, buckets: 7, bucket: "day" },
  "30d": { unit: 86400, buckets: 30, bucket: "day" },
};

export const ACTIVE_WINDOW_SECONDS = 30 * 60;

export function windowFor(range: Range, nowMs = Date.now()) {
  const { unit, buckets, bucket } = RANGES[range];
  const end = Math.floor(nowMs / 1000);
  const span = unit * buckets;
  return { range, unit, buckets, bucket, end, start: end - span, prevStart: end - 2 * span };
}

export type Kpis = {
  visitors: number;
  newVisitors: number;
  returningVisitors: number;
  sessions: number;
  pageViews: number;
  pagesPerSession: number;
  avgSessionSeconds: number;
  bounceRate: number;
  conversions: number;
  conversionRate: number;
};

export type SeriesPoint = {
  t: string;
  visitors: number;
  sessions: number;
  pageViews: number;
  conversions: number;
  prevVisitors: number;
  prevSessions: number;
  prevPageViews: number;
  prevConversions: number;
};

export type ChannelRow = { channel: string; sessions: number; prevSessions: number; visitors: number; share: number; bounceRate: number; conversions: number; conversionRate: number };
export type DeviceRow = { device: string; sessions: number; share: number; conversionRate: number };
export type PageRow = { path: string; views: number; visitors: number; avgSeconds: number; avgScroll: number; entrances: number; exitRate: number };
export type EventRow = { name: string; category: string; count: number; visitors: number };

export type Overview = {
  isSample: boolean;
  hasData: boolean;
  generatedAt: string;
  window: { range: Range; bucket: "hour" | "day"; start: string; end: string; previousStart: string };
  kpis: { current: Kpis; previous: Kpis };
  series: SeriesPoint[];
  channels: ChannelRow[];
  devices: DeviceRow[];
  topPages: PageRow[];
  topEvents: EventRow[];
};

export type ActivityItem = {
  id: string;
  kind: "pageview" | "event";
  name: string;
  category: string;
  path: string | null;
  at: string;
  visitorId: number;
  visitorLabel: string;
  detail: string;
};

export type ActivityFeed = {
  isSample: boolean;
  items: ActivityItem[];
  health: { lastHitAt: string | null; pageViewsLastHour: number; eventsLastHour: number; activeSessions: number };
};

export type VisitorStatus = "active" | "new" | "returning";
export type VisitorRow = {
  id: number;
  label: string;
  identified: boolean;
  anonymousId: string;
  email: string | null;
  company: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  totalSessions: number;
  totalPageViews: number;
  totalEvents: number;
  conversions: number;
  firstChannel: string;
  device: string;
  location: string;
  status: VisitorStatus;
};

export type VisitorList = { isSample: boolean; total: number; rows: VisitorRow[] };

export type VisitorDetail = {
  isSample: boolean;
  visitor: VisitorRow;
  sessions: {
    id: number;
    startedAt: string;
    durationSeconds: number;
    pageViews: number;
    events: number;
    entryPage: string | null;
    exitPage: string | null;
    channel: string;
    landingReferrer: string | null;
    device: string;
    isActive: boolean;
  }[];
  timeline: ActivityItem[];
};

export type Segment = { key: string; name: string; description: string; count: number; share: number };
export type Segments = { isSample: boolean; activeVisitors: number; segments: Segment[] };

/* ------------------------------------------------------------------------ */

const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const ratio = (a: number, b: number) => (b > 0 ? a / b : 0);
/** Raw queries select UNIX_TIMESTAMP(...) so values are timezone-independent epoch seconds. */
const epochDate = (value: unknown) => (value instanceof Date ? value : new Date(num(value) * 1000));
const iso = (value: unknown) => epochDate(value).toISOString();
const at = (epochSeconds: number) => sql`FROM_UNIXTIME(${epochSeconds})`;

async function query<T>(statement: SQL): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  const result = (await db.execute(statement)) as unknown as [T[], unknown];
  return result[0];
}

const emptyKpis = (): Kpis => ({ visitors: 0, newVisitors: 0, returningVisitors: 0, sessions: 0, pageViews: 0, pagesPerSession: 0, avgSessionSeconds: 0, bounceRate: 0, conversions: 0, conversionRate: 0 });

export const visitorLabelSql = sql`COALESCE(NULLIF(v.name, ''), NULLIF(v.email, ''), CONCAT('Anonymous · ', LEFT(v.anonymousId, 10)))`;

export function formatDevice(deviceType?: string | null, browser?: string | null) {
  return [deviceType, browser].filter(Boolean).join(" · ") || "Unknown";
}
export function formatLocation(city?: string | null, country?: string | null) {
  return [city, country].filter(Boolean).join(", ") || "Unknown";
}

export function visitorStatus(lastSeenAt: Date, totalSessions: number, nowMs = Date.now()): VisitorStatus {
  if (lastSeenAt.getTime() >= nowMs - ACTIVE_WINDOW_SECONDS * 1000) return "active";
  return totalSessions <= 1 ? "new" : "returning";
}

/* ---------------------------------- Overview ---------------------------------- */

export async function getAnalyticsOverview(range: Range = "7d"): Promise<Overview> {
  const db = await getDb();
  if (!db) {
    if (isSampleMode()) return sample.sampleOverview(range);
    throw new Error("Database is not configured");
  }

  const w = windowFor(range);
  const inWindow = (column: SQL) => sql`${column} >= ${at(w.prevStart)} AND ${column} < ${at(w.end)}`;
  const isCurrent = (column: SQL) => sql`(UNIX_TIMESTAMP(${column}) >= ${w.start})`;
  const bucketOf = (column: SQL) => sql`FLOOR((UNIX_TIMESTAMP(${column}) - ${w.prevStart}) / ${w.unit})`;
  const startedAt = sql`startedAt`;
  const viewedAt = sql`viewedAt`;
  const occurredAt = sql`occurredAt`;
  const firstSeenAt = sql`firstSeenAt`;

  const [anyData, sessionKpis, visitorKpis, pageViewKpis, conversionKpis, sessionSeries, pageViewSeries, conversionSeries, channels, devices, pages, exits, entrances, topEvents] = await Promise.all([
    query<{ x: number }>(sql`SELECT EXISTS(SELECT 1 FROM sessions) AS x`),
    query<{ cur: number; sessions: number; visitors: number; bounces: string; avgDur: string }>(sql`
      SELECT ${isCurrent(startedAt)} AS cur, COUNT(*) AS sessions, COUNT(DISTINCT visitorId) AS visitors,
        SUM(CASE WHEN pageViews <= 1 AND events = 0 THEN 1 ELSE 0 END) AS bounces, AVG(durationSeconds) AS avgDur
      FROM sessions WHERE ${inWindow(startedAt)} GROUP BY cur`),
    query<{ cur: number; newVisitors: number }>(sql`
      SELECT ${isCurrent(firstSeenAt)} AS cur, COUNT(*) AS newVisitors FROM visitors WHERE ${inWindow(firstSeenAt)} GROUP BY cur`),
    query<{ cur: number; pageViews: number }>(sql`
      SELECT ${isCurrent(viewedAt)} AS cur, COUNT(*) AS pageViews FROM page_views WHERE ${inWindow(viewedAt)} GROUP BY cur`),
    query<{ cur: number; conversions: number; convertedSessions: number }>(sql`
      SELECT ${isCurrent(occurredAt)} AS cur, COUNT(*) AS conversions, COUNT(DISTINCT sessionId) AS convertedSessions
      FROM events WHERE category = 'conversion' AND ${inWindow(occurredAt)} GROUP BY cur`),
    query<{ b: number; sessions: number; visitors: number }>(sql`
      SELECT ${bucketOf(startedAt)} AS b, COUNT(*) AS sessions, COUNT(DISTINCT visitorId) AS visitors
      FROM sessions WHERE ${inWindow(startedAt)} GROUP BY b`),
    query<{ b: number; pageViews: number }>(sql`
      SELECT ${bucketOf(viewedAt)} AS b, COUNT(*) AS pageViews FROM page_views WHERE ${inWindow(viewedAt)} GROUP BY b`),
    query<{ b: number; conversions: number }>(sql`
      SELECT ${bucketOf(occurredAt)} AS b, COUNT(*) AS conversions FROM events WHERE category = 'conversion' AND ${inWindow(occurredAt)} GROUP BY b`),
    query<{ channel: string; cur: number; sessions: number; visitors: number; bounces: string; converted: string; conversions: string }>(sql`
      SELECT s.channel AS channel, ${isCurrent(sql`s.startedAt`)} AS cur, COUNT(*) AS sessions, COUNT(DISTINCT s.visitorId) AS visitors,
        SUM(CASE WHEN s.pageViews <= 1 AND s.events = 0 THEN 1 ELSE 0 END) AS bounces,
        SUM(CASE WHEN c.sessionId IS NULL THEN 0 ELSE 1 END) AS converted,
        COALESCE(SUM(c.n), 0) AS conversions
      FROM sessions s
      LEFT JOIN (SELECT sessionId, COUNT(*) AS n FROM events WHERE category = 'conversion' AND ${inWindow(occurredAt)} GROUP BY sessionId) c ON c.sessionId = s.id
      WHERE ${inWindow(sql`s.startedAt`)} GROUP BY s.channel, cur`),
    query<{ device: string; sessions: number; converted: string }>(sql`
      SELECT COALESCE(NULLIF(s.deviceType, ''), 'Unknown') AS device, COUNT(*) AS sessions,
        SUM(CASE WHEN c.sessionId IS NULL THEN 0 ELSE 1 END) AS converted
      FROM sessions s
      LEFT JOIN (SELECT DISTINCT sessionId FROM events WHERE category = 'conversion' AND occurredAt >= ${at(w.start)}) c ON c.sessionId = s.id
      WHERE s.startedAt >= ${at(w.start)} AND s.startedAt < ${at(w.end)} GROUP BY device ORDER BY sessions DESC`),
    query<{ path: string; views: number; visitors: number; avgSeconds: string; avgScroll: string }>(sql`
      SELECT path, COUNT(*) AS views, COUNT(DISTINCT visitorId) AS visitors,
        AVG(NULLIF(durationSeconds, 0)) AS avgSeconds, AVG(NULLIF(scrollDepth, 0)) AS avgScroll
      FROM page_views WHERE viewedAt >= ${at(w.start)} AND viewedAt < ${at(w.end)}
      GROUP BY path ORDER BY views DESC LIMIT 10`),
    query<{ path: string; n: number }>(sql`
      SELECT exitPage AS path, COUNT(*) AS n FROM sessions WHERE startedAt >= ${at(w.start)} AND startedAt < ${at(w.end)} AND exitPage IS NOT NULL GROUP BY exitPage`),
    query<{ path: string; n: number }>(sql`
      SELECT entryPage AS path, COUNT(*) AS n FROM sessions WHERE startedAt >= ${at(w.start)} AND startedAt < ${at(w.end)} AND entryPage IS NOT NULL GROUP BY entryPage`),
    query<{ name: string; category: string; count: number; visitors: number }>(sql`
      SELECT name, category, COUNT(*) AS count, COUNT(DISTINCT visitorId) AS visitors
      FROM events WHERE occurredAt >= ${at(w.start)} AND occurredAt < ${at(w.end)}
      GROUP BY name, category ORDER BY count DESC LIMIT 10`),
  ]);

  const kpis = { current: emptyKpis(), previous: emptyKpis() };
  for (const row of sessionKpis) {
    const target = num(row.cur) ? kpis.current : kpis.previous;
    target.sessions = num(row.sessions);
    target.visitors = num(row.visitors);
    target.bounceRate = ratio(num(row.bounces), target.sessions);
    target.avgSessionSeconds = Math.round(num(row.avgDur));
  }
  for (const row of visitorKpis) (num(row.cur) ? kpis.current : kpis.previous).newVisitors = num(row.newVisitors);
  for (const row of pageViewKpis) (num(row.cur) ? kpis.current : kpis.previous).pageViews = num(row.pageViews);
  for (const row of conversionKpis) {
    const target = num(row.cur) ? kpis.current : kpis.previous;
    target.conversions = num(row.conversions);
    target.conversionRate = ratio(num(row.convertedSessions), target.sessions);
  }
  for (const k of [kpis.current, kpis.previous]) {
    k.newVisitors = Math.min(k.newVisitors, k.visitors);
    k.returningVisitors = Math.max(0, k.visitors - k.newVisitors);
    k.pagesPerSession = ratio(k.pageViews, k.sessions);
  }

  const series: SeriesPoint[] = Array.from({ length: w.buckets }, (_, i) => ({
    t: new Date((w.start + i * w.unit) * 1000).toISOString(),
    visitors: 0, sessions: 0, pageViews: 0, conversions: 0,
    prevVisitors: 0, prevSessions: 0, prevPageViews: 0, prevConversions: 0,
  }));
  const place = (bucket: number, apply: (point: SeriesPoint, previous: boolean) => void) => {
    const b = num(bucket);
    if (b < 0 || b >= 2 * w.buckets) return;
    const previous = b < w.buckets;
    apply(series[previous ? b : b - w.buckets], previous);
  };
  for (const row of sessionSeries) place(row.b, (p, prev) => { if (prev) { p.prevSessions = num(row.sessions); p.prevVisitors = num(row.visitors); } else { p.sessions = num(row.sessions); p.visitors = num(row.visitors); } });
  for (const row of pageViewSeries) place(row.b, (p, prev) => { if (prev) p.prevPageViews = num(row.pageViews); else p.pageViews = num(row.pageViews); });
  for (const row of conversionSeries) place(row.b, (p, prev) => { if (prev) p.prevConversions = num(row.conversions); else p.conversions = num(row.conversions); });

  const channelMap = new Map<string, ChannelRow>();
  for (const row of channels) {
    const entry = channelMap.get(row.channel) ?? { channel: row.channel, sessions: 0, prevSessions: 0, visitors: 0, share: 0, bounceRate: 0, conversions: 0, conversionRate: 0 };
    if (num(row.cur)) {
      entry.sessions = num(row.sessions);
      entry.visitors = num(row.visitors);
      entry.bounceRate = ratio(num(row.bounces), entry.sessions);
      entry.conversions = num(row.conversions);
      entry.conversionRate = ratio(num(row.converted), entry.sessions);
    } else entry.prevSessions = num(row.sessions);
    channelMap.set(row.channel, entry);
  }
  const channelRows = Array.from(channelMap.values())
    .map(row => ({ ...row, share: ratio(row.sessions, kpis.current.sessions) }))
    .sort((a, b) => b.sessions - a.sessions || b.prevSessions - a.prevSessions);

  const exitMap = new Map(exits.map(row => [row.path, num(row.n)]));
  const entryMap = new Map(entrances.map(row => [row.path, num(row.n)]));

  return {
    isSample: false,
    hasData: Boolean(num(anyData[0]?.x)),
    generatedAt: new Date().toISOString(),
    window: { range, bucket: w.bucket, start: new Date(w.start * 1000).toISOString(), end: new Date(w.end * 1000).toISOString(), previousStart: new Date(w.prevStart * 1000).toISOString() },
    kpis,
    series,
    channels: channelRows,
    devices: devices.map(row => ({ device: row.device, sessions: num(row.sessions), share: ratio(num(row.sessions), kpis.current.sessions), conversionRate: ratio(num(row.converted), num(row.sessions)) })),
    topPages: pages.map(row => ({
      path: row.path,
      views: num(row.views),
      visitors: num(row.visitors),
      avgSeconds: Math.round(num(row.avgSeconds)),
      avgScroll: Math.round(num(row.avgScroll)),
      entrances: entryMap.get(row.path) ?? 0,
      exitRate: Math.min(1, ratio(exitMap.get(row.path) ?? 0, num(row.views))),
    })),
    topEvents: topEvents.map(row => ({ name: row.name, category: row.category, count: num(row.count), visitors: num(row.visitors) })),
  };
}

/* ---------------------------------- Activity ---------------------------------- */

export function describeProperties(raw: string | null | undefined) {
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed)
      .filter(([, value]) => value !== null && value !== undefined && value !== "")
      .slice(0, 4)
      .map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
      .join(" · ")
      .slice(0, 160);
  } catch {
    return "";
  }
}

type ActivityRowRaw = { id: number; kind: "pageview" | "event"; name: string; category: string; path: string | null; at: number; visitorId: number; visitorLabel: string; detail: string | null };

function toActivity(row: ActivityRowRaw): ActivityItem {
  return {
    id: `${row.kind}-${row.id}`,
    kind: row.kind,
    name: row.name,
    category: row.category,
    path: row.path,
    at: iso(row.at),
    visitorId: num(row.visitorId),
    visitorLabel: row.visitorLabel,
    detail: row.kind === "event" ? describeProperties(row.detail) : row.detail ?? "",
  };
}

async function activityRows(filter: SQL | undefined, limit: number, category = "all") {
  const where = (extra?: SQL) => {
    const parts = [filter, extra].filter((part): part is SQL => Boolean(part));
    return parts.length ? sql`WHERE ${sql.join(parts, sql` AND `)}` : sql``;
  };
  const wantViews = category === "all" || category === "pageview";
  const wantEvents = category !== "pageview";
  const [views, events] = await Promise.all([
    wantViews
      ? query<ActivityRowRaw>(sql`
      SELECT p.id, 'pageview' AS kind, 'page_view' AS name, 'pageview' AS category, p.path, UNIX_TIMESTAMP(p.viewedAt) AS at, p.visitorId, ${visitorLabelSql} AS visitorLabel, p.title AS detail
      FROM page_views p JOIN visitors v ON v.id = p.visitorId ${where()} ORDER BY p.viewedAt DESC, p.id DESC LIMIT ${limit}`)
      : Promise.resolve([]),
    wantEvents
      ? query<ActivityRowRaw>(sql`
      SELECT e.id, 'event' AS kind, e.name, e.category, e.path, UNIX_TIMESTAMP(e.occurredAt) AS at, e.visitorId, ${visitorLabelSql} AS visitorLabel, e.properties AS detail
      FROM events e JOIN visitors v ON v.id = e.visitorId ${where(category === "all" ? undefined : sql`e.category = ${category}`)} ORDER BY e.occurredAt DESC, e.id DESC LIMIT ${limit}`)
      : Promise.resolve([]),
  ]);
  return [...views, ...events]
    .map(toActivity)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

export async function getActivity(limit = 40, category = "all"): Promise<ActivityFeed> {
  const db = await getDb();
  if (!db) {
    if (isSampleMode()) return sample.sampleActivity(limit, category);
    throw new Error("Database is not configured");
  }
  const now = Math.floor(Date.now() / 1000);
  const [rows, health] = await Promise.all([
    activityRows(undefined, limit, category),
    query<{ lastView: number | null; lastEvent: number | null; views: number; events: number; active: number }>(sql`
      SELECT
        (SELECT UNIX_TIMESTAMP(MAX(viewedAt)) FROM page_views) AS lastView,
        (SELECT UNIX_TIMESTAMP(MAX(occurredAt)) FROM events) AS lastEvent,
        (SELECT COUNT(*) FROM page_views WHERE viewedAt >= ${at(now - 3600)}) AS views,
        (SELECT COUNT(*) FROM events WHERE occurredAt >= ${at(now - 3600)}) AS events,
        (SELECT COUNT(*) FROM sessions WHERE endedAt >= ${at(now - ACTIVE_WINDOW_SECONDS)}) AS active`),
  ]);
  const h = health[0];
  const last = [h?.lastView, h?.lastEvent].filter(value => value !== null && value !== undefined).map(value => num(value) * 1000);
  return {
    isSample: false,
    items: rows,
    health: {
      lastHitAt: last.length ? new Date(Math.max(...last)).toISOString() : null,
      pageViewsLastHour: num(h?.views),
      eventsLastHour: num(h?.events),
      activeSessions: num(h?.active),
    },
  };
}

/* ---------------------------------- Visitors ---------------------------------- */

const escapeLike = (value: string) => value.replace(/[\\%_]/g, match => `\\${match}`);

type VisitorRaw = {
  id: number; anonymousId: string; name: string | null; email: string | null; company: string | null;
  firstSeenAt: number; lastSeenAt: number; totalSessions: number; totalPageViews: number; totalEvents: number;
  label: string; conversions: number; firstChannel: string | null; deviceType: string | null; browser: string | null; city: string | null; country: string | null;
};

function toVisitorRow(row: VisitorRaw): VisitorRow {
  const lastSeen = epochDate(row.lastSeenAt);
  return {
    id: num(row.id),
    label: row.label,
    identified: Boolean(row.email || row.name),
    anonymousId: row.anonymousId,
    email: row.email,
    company: row.company,
    firstSeenAt: iso(row.firstSeenAt),
    lastSeenAt: lastSeen.toISOString(),
    totalSessions: num(row.totalSessions),
    totalPageViews: num(row.totalPageViews),
    totalEvents: num(row.totalEvents),
    conversions: num(row.conversions),
    firstChannel: row.firstChannel ?? "Direct",
    device: formatDevice(row.deviceType, row.browser),
    location: formatLocation(row.city, row.country),
    status: visitorStatus(lastSeen, num(row.totalSessions)),
  };
}

const visitorSelect = sql`
  SELECT v.id, v.anonymousId, v.name, v.email, v.company, UNIX_TIMESTAMP(v.firstSeenAt) AS firstSeenAt, UNIX_TIMESTAMP(v.lastSeenAt) AS lastSeenAt, v.totalSessions, v.totalPageViews, v.totalEvents,
    ${visitorLabelSql} AS label,
    (SELECT COUNT(*) FROM events e WHERE e.visitorId = v.id AND e.category = 'conversion') AS conversions,
    (SELECT s.channel FROM sessions s WHERE s.visitorId = v.id ORDER BY s.startedAt ASC, s.id ASC LIMIT 1) AS firstChannel,
    ls.deviceType, ls.browser, ls.city, ls.country
  FROM visitors v
  LEFT JOIN sessions ls ON ls.id = (SELECT MAX(s2.id) FROM sessions s2 WHERE s2.visitorId = v.id)`;

export async function listVisitors(search = "", status: "all" | VisitorStatus = "all", limit = 100): Promise<VisitorList> {
  const db = await getDb();
  if (!db) {
    if (isSampleMode()) return sample.sampleVisitors(search, status);
    throw new Error("Database is not configured");
  }
  const activeSince = at(Math.floor(Date.now() / 1000) - ACTIVE_WINDOW_SECONDS);
  const filters: SQL[] = [];
  const term = search.trim();
  if (term) {
    const pattern = `%${escapeLike(term)}%`;
    filters.push(sql`(v.name LIKE ${pattern} OR v.email LIKE ${pattern} OR v.company LIKE ${pattern} OR v.anonymousId LIKE ${pattern})`);
  }
  if (status === "active") filters.push(sql`v.lastSeenAt >= ${activeSince}`);
  if (status === "new") filters.push(sql`v.lastSeenAt < ${activeSince} AND v.totalSessions <= 1`);
  if (status === "returning") filters.push(sql`v.lastSeenAt < ${activeSince} AND v.totalSessions > 1`);
  const where = filters.length ? sql`WHERE ${sql.join(filters, sql` AND `)}` : sql``;

  const [rows, total] = await Promise.all([
    query<VisitorRaw>(sql`${visitorSelect} ${where} ORDER BY v.lastSeenAt DESC LIMIT ${limit}`),
    query<{ n: number }>(sql`SELECT COUNT(*) AS n FROM visitors v ${where}`),
  ]);
  return { isSample: false, total: num(total[0]?.n), rows: rows.map(toVisitorRow) };
}

export async function getVisitorDetail(id: number): Promise<VisitorDetail | null> {
  const db = await getDb();
  if (!db) {
    if (isSampleMode()) return sample.sampleVisitorDetail(id);
    throw new Error("Database is not configured");
  }
  const rows = await query<VisitorRaw>(sql`${visitorSelect} WHERE v.id = ${id} LIMIT 1`);
  if (!rows[0]) return null;
  const [sessionRows, timeline] = await Promise.all([
    query<{ id: number; startedAt: number; durationSeconds: number; pageViews: number; events: number; entryPage: string | null; exitPage: string | null; channel: string; landingReferrer: string | null; deviceType: string | null; browser: string | null; endedAt: number | null }>(sql`
      SELECT id, UNIX_TIMESTAMP(startedAt) AS startedAt, durationSeconds, pageViews, events, entryPage, exitPage, channel, landingReferrer, deviceType, browser, UNIX_TIMESTAMP(endedAt) AS endedAt
      FROM sessions WHERE visitorId = ${id} ORDER BY startedAt DESC LIMIT 25`),
    activityRows(sql`v.id = ${id}`, 80),
  ]);
  const activeSince = Date.now() - ACTIVE_WINDOW_SECONDS * 1000;
  return {
    isSample: false,
    visitor: toVisitorRow(rows[0]),
    sessions: sessionRows.map(s => ({
      id: num(s.id),
      startedAt: iso(s.startedAt),
      durationSeconds: num(s.durationSeconds),
      pageViews: num(s.pageViews),
      events: num(s.events),
      entryPage: s.entryPage,
      exitPage: s.exitPage,
      channel: s.channel,
      landingReferrer: s.landingReferrer,
      device: formatDevice(s.deviceType, s.browser),
      isActive: s.endedAt !== null && num(s.endedAt) * 1000 >= activeSince,
    })),
    timeline,
  };
}

/* ---------------------------------- Segments ---------------------------------- */

export async function getSegments(range: Range = "30d"): Promise<Segments> {
  const db = await getDb();
  if (!db) {
    if (isSampleMode()) return sample.sampleSegments(range);
    throw new Error("Database is not configured");
  }
  const w = windowFor(range);
  const from = at(w.start);
  const [row] = await query<{ active: number; converters: number; returners: number; identified: number; bounced: number; deepReaders: number; newcomers: number }>(sql`
    SELECT
      (SELECT COUNT(DISTINCT visitorId) FROM sessions WHERE startedAt >= ${from}) AS active,
      (SELECT COUNT(DISTINCT visitorId) FROM events WHERE category = 'conversion' AND occurredAt >= ${from}) AS converters,
      (SELECT COUNT(*) FROM (SELECT visitorId FROM sessions WHERE startedAt >= ${from} GROUP BY visitorId HAVING COUNT(*) >= 2) r) AS returners,
      (SELECT COUNT(DISTINCT s.visitorId) FROM sessions s JOIN visitors v ON v.id = s.visitorId WHERE s.startedAt >= ${from} AND v.email IS NOT NULL AND v.email <> '') AS identified,
      (SELECT COUNT(*) FROM (SELECT visitorId FROM sessions WHERE startedAt >= ${from} GROUP BY visitorId HAVING COUNT(*) = 1 AND MAX(pageViews) <= 1 AND MAX(events) = 0) b) AS bounced,
      (SELECT COUNT(DISTINCT visitorId) FROM page_views WHERE viewedAt >= ${from} AND scrollDepth >= 75 AND durationSeconds >= 30) AS deepReaders,
      (SELECT COUNT(*) FROM visitors WHERE firstSeenAt >= ${from}) AS newcomers`);
  const active = num(row?.active);
  return { isSample: false, activeVisitors: active, segments: buildSegments(active, row) };
}

export function buildSegments(active: number, counts: Partial<Record<"converters" | "returners" | "identified" | "bounced" | "deepReaders" | "newcomers", unknown>> | undefined): Segment[] {
  const make = (key: string, name: string, description: string, value: unknown): Segment => ({ key, name, description, count: num(value), share: ratio(num(value), active) });
  return [
    make("converters", "Converters", "Fired at least one event in the “conversion” category.", counts?.converters),
    make("returners", "Engaged returners", "Two or more sessions within the window.", counts?.returners),
    make("deepReaders", "Deep readers", "Scrolled ≥ 75% of a page and stayed ≥ 30 seconds.", counts?.deepReaders),
    make("identified", "Identified", "Shared an email through VisitorSignal.identify().", counts?.identified),
    make("newcomers", "First-time visitors", "First seen inside the window.", counts?.newcomers),
    make("bounced", "Single-page bouncers", "One session, one page, no interaction events.", counts?.bounced),
  ];
}
