/**
 * Deterministic sample data, served ONLY in sample mode (no DATABASE_URL and
 * not production). Every payload carries `isSample: true` and the UI labels it.
 * Numbers are generated from one seeded model so totals, series and breakdowns
 * stay internally consistent.
 */
import type { ActivityFeed, ActivityItem, Overview, Range, Segments, VisitorDetail, VisitorList, VisitorRow, VisitorStatus } from "./analytics";
import { buildSegments, windowFor } from "./analytics";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CHANNEL_MIX = [
  { channel: "Organic search", share: 0.38, bounce: 0.41, conv: 0.052 },
  { channel: "Direct", share: 0.24, bounce: 0.36, conv: 0.071 },
  { channel: "Referral", share: 0.13, bounce: 0.33, conv: 0.064 },
  { channel: "Social", share: 0.12, bounce: 0.58, conv: 0.019 },
  { channel: "Paid search", share: 0.09, bounce: 0.47, conv: 0.043 },
  { channel: "Email", share: 0.04, bounce: 0.29, conv: 0.094 },
];
const DEVICE_MIX = [
  { device: "Desktop", share: 0.54, conv: 0.067 },
  { device: "Mobile", share: 0.39, conv: 0.031 },
  { device: "Tablet", share: 0.07, conv: 0.045 },
];
const PAGES = [
  { path: "/", weight: 0.27, avg: 48, scroll: 52, entry: 0.42, exit: 0.31 },
  { path: "/properties", weight: 0.22, avg: 151, scroll: 71, entry: 0.18, exit: 0.24 },
  { path: "/properties/harbor-lofts", weight: 0.11, avg: 197, scroll: 78, entry: 0.11, exit: 0.29 },
  { path: "/pricing", weight: 0.1, avg: 94, scroll: 64, entry: 0.06, exit: 0.38 },
  { path: "/insights/2026-market-report", weight: 0.09, avg: 236, scroll: 69, entry: 0.13, exit: 0.44 },
  { path: "/contact", weight: 0.07, avg: 83, scroll: 81, entry: 0.03, exit: 0.21 },
  { path: "/about", weight: 0.05, avg: 57, scroll: 46, entry: 0.02, exit: 0.35 },
];
const EVENTS = [
  { name: "property_filter_used", category: "engagement", perSession: 0.42, uniq: 0.55 },
  { name: "gallery_opened", category: "engagement", perSession: 0.31, uniq: 0.62 },
  { name: "pricing_toggle", category: "intent", perSession: 0.12, uniq: 0.7 },
  { name: "download_market_report", category: "conversion", perSession: 0.021, uniq: 0.93 },
  { name: "schedule_tour", category: "conversion", perSession: 0.018, uniq: 0.96 },
  { name: "contact_form_submitted", category: "conversion", perSession: 0.012, uniq: 0.98 },
];

function shapeFor(range: Range, index: number, startEpoch: number, unit: number) {
  const date = new Date((startEpoch + index * unit) * 1000);
  if (range === "24h") {
    const hour = date.getUTCHours();
    return 0.35 + 0.65 * Math.max(0, Math.sin(((hour - 6) / 24) * Math.PI * 2) * 0.5 + 0.5);
  }
  const day = date.getUTCDay();
  return day === 0 || day === 6 ? 0.72 : 1;
}

export function sampleOverview(range: Range): Overview {
  const w = windowFor(range);
  const rand = mulberry32(range === "24h" ? 11 : range === "7d" ? 7 : 30);
  const base = range === "24h" ? 9 : 164;
  const series = Array.from({ length: w.buckets }, (_, i) => {
    const growth = 1 + (i / w.buckets) * 0.08;
    const cur = Math.round(base * shapeFor(range, i, w.start, w.unit) * growth * (0.88 + rand() * 0.24));
    const prev = Math.round(base * shapeFor(range, i, w.prevStart, w.unit) * 0.91 * (0.88 + rand() * 0.24));
    const conv = (n: number) => Math.round(n * 1.27 * (0.045 + rand() * 0.02));
    return {
      t: new Date((w.start + i * w.unit) * 1000).toISOString(),
      visitors: cur,
      sessions: Math.round(cur * 1.27),
      pageViews: Math.round(cur * 1.27 * 2.9),
      conversions: conv(cur),
      prevVisitors: prev,
      prevSessions: Math.round(prev * 1.24),
      prevPageViews: Math.round(prev * 1.24 * 2.7),
      prevConversions: conv(prev),
    };
  });
  const sum = (key: keyof (typeof series)[number]) => series.reduce((total, point) => total + Number(point[key]), 0);
  // Daily visitors overlap across days, so window uniques are lower than the sum.
  const dedupe = range === "24h" ? 0.93 : range === "7d" ? 0.82 : 0.71;
  const current = { visitors: Math.round(sum("visitors") * dedupe), sessions: sum("sessions"), pageViews: sum("pageViews"), conversions: sum("conversions") };
  const previous = { visitors: Math.round(sum("prevVisitors") * dedupe), sessions: sum("prevSessions"), pageViews: sum("prevPageViews"), conversions: sum("prevConversions") };
  const kpi = (k: typeof current, bounce: number, dur: number, newShare: number) => ({
    ...k,
    newVisitors: Math.round(k.visitors * newShare),
    returningVisitors: k.visitors - Math.round(k.visitors * newShare),
    pagesPerSession: k.pageViews / Math.max(1, k.sessions),
    avgSessionSeconds: dur,
    bounceRate: bounce,
    conversionRate: (k.conversions * 0.86) / Math.max(1, k.sessions),
  });

  const channels = CHANNEL_MIX.map(c => {
    const sessions = Math.round(current.sessions * c.share);
    return {
      channel: c.channel,
      sessions,
      prevSessions: Math.round(previous.sessions * c.share * (c.channel === "Social" ? 1.18 : c.channel === "Organic search" ? 0.9 : 1)),
      visitors: Math.round(sessions * 0.8),
      share: c.share,
      bounceRate: c.bounce,
      conversions: Math.round(sessions * c.conv * 1.15),
      conversionRate: c.conv,
    };
  });

  return {
    isSample: true,
    hasData: true,
    generatedAt: new Date().toISOString(),
    window: { range, bucket: w.bucket, start: new Date(w.start * 1000).toISOString(), end: new Date(w.end * 1000).toISOString(), previousStart: new Date(w.prevStart * 1000).toISOString() },
    kpis: { current: kpi(current, 0.418, 212, 0.64), previous: kpi(previous, 0.437, 198, 0.67) },
    series,
    channels,
    devices: DEVICE_MIX.map(d => ({ device: d.device, sessions: Math.round(current.sessions * d.share), share: d.share, conversionRate: d.conv })),
    topPages: PAGES.map(p => {
      const views = Math.round(current.pageViews * p.weight);
      return { path: p.path, views, visitors: Math.round(views * 0.62), avgSeconds: p.avg, avgScroll: p.scroll, entrances: Math.round(current.sessions * p.entry), exitRate: p.exit };
    }),
    topEvents: EVENTS.map(e => {
      const count = Math.max(1, Math.round(current.sessions * e.perSession));
      return { name: e.name, category: e.category, count, visitors: Math.round(count * e.uniq) };
    }).sort((a, b) => b.count - a.count),
  };
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const SAMPLE_VISITORS: (Omit<VisitorRow, "status" | "lastSeenAt" | "firstSeenAt"> & { lastSeenMin: number; firstSeenMin: number })[] = [
  { id: 1, label: "Avery Morgan", identified: true, anonymousId: "v_8f3c2a91", email: "avery@example.com", company: "Northstar Holdings", lastSeenMin: 4, firstSeenMin: 1020, totalSessions: 4, totalPageViews: 18, totalEvents: 11, conversions: 2, firstChannel: "Organic search", device: "Desktop · Chrome", location: "Austin, US" },
  { id: 2, label: "Anonymous · v_31a9e4c0", identified: false, anonymousId: "v_31a9e4c0", email: null, company: null, lastSeenMin: 12, firstSeenMin: 12, totalSessions: 1, totalPageViews: 6, totalEvents: 3, conversions: 0, firstChannel: "Social", device: "Mobile · Safari", location: "Denver, US" },
  { id: 3, label: "Priya Shah", identified: true, anonymousId: "v_b1e7d044", email: "priya@example.org", company: "Harborview Capital", lastSeenMin: 102, firstSeenMin: 2520, totalSessions: 7, totalPageViews: 31, totalEvents: 19, conversions: 1, firstChannel: "Direct", device: "Desktop · Edge", location: "Miami, US" },
  { id: 4, label: "Anonymous · v_5cc8215e", identified: false, anonymousId: "v_5cc8215e", email: null, company: null, lastSeenMin: 186, firstSeenMin: 186, totalSessions: 1, totalPageViews: 1, totalEvents: 0, conversions: 0, firstChannel: "Paid search", device: "Tablet · Chrome", location: "Phoenix, US" },
  { id: 5, label: "Taylor Brooks", identified: true, anonymousId: "v_e93a11f2", email: "taylor@example.net", company: "Brookstone Partners", lastSeenMin: 390, firstSeenMin: 6300, totalSessions: 9, totalPageViews: 47, totalEvents: 26, conversions: 3, firstChannel: "Referral", device: "Desktop · Chrome", location: "Chicago, US" },
  { id: 6, label: "Anonymous · v_2d881c7a", identified: false, anonymousId: "v_2d881c7a", email: null, company: null, lastSeenMin: 492, firstSeenMin: 4400, totalSessions: 3, totalPageViews: 9, totalEvents: 2, conversions: 0, firstChannel: "Email", device: "Mobile · Chrome", location: "Seattle, US" },
];

function sampleRows(): VisitorRow[] {
  return SAMPLE_VISITORS.map(({ lastSeenMin, firstSeenMin, ...row }) => ({
    ...row,
    lastSeenAt: minutesAgo(lastSeenMin),
    firstSeenAt: minutesAgo(firstSeenMin),
    status: (lastSeenMin <= 30 ? "active" : row.totalSessions <= 1 ? "new" : "returning") as VisitorStatus,
  }));
}

export function sampleVisitors(search: string, status: "all" | VisitorStatus): VisitorList {
  const term = search.trim().toLowerCase();
  const rows = sampleRows().filter(row => (!term || `${row.label} ${row.email ?? ""} ${row.company ?? ""} ${row.anonymousId}`.toLowerCase().includes(term)) && (status === "all" || row.status === status));
  return { isSample: true, total: rows.length, rows };
}

const activitySeed: [number, "pageview" | "event", string, string, string, number, string][] = [
  [3, "event", "schedule_tour", "conversion", "/properties/harbor-lofts", 1, "unit: 4B · date: Saturday"],
  [6, "pageview", "page_view", "pageview", "/properties/harbor-lofts", 1, "Harbor Lofts — 2 & 3 bed residences"],
  [11, "event", "gallery_opened", "engagement", "/properties", 2, "listing: harbor-lofts"],
  [13, "pageview", "page_view", "pageview", "/properties", 2, "Available properties"],
  [27, "event", "pricing_toggle", "intent", "/pricing", 3, "plan: annual"],
  [41, "event", "download_market_report", "conversion", "/insights/2026-market-report", 5, "format: pdf"],
  [58, "pageview", "page_view", "pageview", "/", 4, "Home"],
  [74, "event", "property_filter_used", "engagement", "/properties", 6, "beds: 2 · city: Austin"],
  [96, "pageview", "page_view", "pageview", "/contact", 3, "Contact us"],
  [118, "event", "contact_form_submitted", "conversion", "/contact", 3, "topic: viewing"],
];

function sampleItems(): ActivityItem[] {
  const labels = new Map(sampleRows().map(row => [row.id, row.label]));
  return activitySeed.map(([min, kind, name, category, path, visitorId, detail], index) => ({
    id: `sample-${index}`,
    kind,
    name,
    category,
    path,
    at: minutesAgo(min),
    visitorId,
    visitorLabel: labels.get(visitorId) ?? "Anonymous",
    detail,
  }));
}

export function sampleActivity(limit: number, category: string): ActivityFeed {
  const items = sampleItems().filter(item => category === "all" || item.category === category).slice(0, limit);
  return { isSample: true, items, health: { lastHitAt: minutesAgo(3), pageViewsLastHour: 214, eventsLastHour: 87, activeSessions: 9 } };
}

export function sampleVisitorDetail(id: number): VisitorDetail | null {
  const visitor = sampleRows().find(row => row.id === id);
  if (!visitor) return null;
  return {
    isSample: true,
    visitor,
    sessions: Array.from({ length: Math.min(visitor.totalSessions, 4) }, (_, i) => ({
      id: id * 100 + i,
      startedAt: minutesAgo(i === 0 ? 18 : i * 1300),
      durationSeconds: [412, 288, 156, 97][i] ?? 120,
      pageViews: [6, 4, 3, 2][i] ?? 1,
      events: [4, 3, 1, 0][i] ?? 0,
      entryPage: ["/", "/insights/2026-market-report", "/pricing", "/"][i] ?? "/",
      exitPage: ["/properties/harbor-lofts", "/properties", "/", "/about"][i] ?? "/",
      channel: i === visitor.totalSessions - 1 || i === 3 ? visitor.firstChannel : "Direct",
      landingReferrer: i === 0 ? null : "https://www.google.com/",
      device: visitor.device,
      isActive: i === 0 && visitor.status === "active",
    })),
    timeline: sampleItems().filter(item => item.visitorId === id),
  };
}

export function sampleSegments(range: Range): Segments {
  const active = Math.round(sampleOverview(range).kpis.current.visitors);
  return {
    isSample: true,
    activeVisitors: active,
    segments: buildSegments(active, {
      converters: Math.round(active * 0.058),
      returners: Math.round(active * 0.24),
      deepReaders: Math.round(active * 0.31),
      identified: Math.round(active * 0.087),
      newcomers: Math.round(active * 0.64),
      bounced: Math.round(active * 0.33),
    }),
  };
}
