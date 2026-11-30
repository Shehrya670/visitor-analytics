import { desc } from "drizzle-orm";
import { insights } from "../drizzle/schema";
import { getDb } from "./db";
import { getAnalyticsOverview, type Overview } from "./analytics";
import { invokeLLM } from "./_core/llm";
import { ENV } from "./_core/env";

export type Severity = "info" | "watch" | "critical";
export type InsightItem = { kind: string; severity: Severity; title: string; summary: string; evidence: string; recommendation: string };
export type InsightsResult = {
  isSample: boolean;
  source: "model" | "rules" | "insufficient-data";
  generatedAt: string;
  items: (InsightItem & { id: number })[];
};

const CACHE_MS = 30 * 60_000;
const MIN_REFRESH_MS = 60_000;
/** Below this many sessions in the window, period-over-period changes are mostly noise. */
export const MIN_SESSIONS = 30;
const MIN_SEGMENT_SESSIONS = 20;

const pct = (value: number) => `${(value * 100).toFixed(1)}%`;
const change = (current: number, previous: number) => (previous > 0 ? (current - previous) / previous : null);
const signed = (value: number) => `${value >= 0 ? "+" : ""}${(value * 100).toFixed(0)}%`;
const periodLabel = (range: string) => (range === "24h" ? "previous 24 hours" : range === "7d" ? "previous 7 days" : "previous 30 days");

/**
 * Deterministic findings computed from the overview. Each one cites the exact
 * numbers it is based on and is only emitted when the sample is large enough.
 */
export function buildRuleInsights(overview: Overview): InsightItem[] {
  const { current: cur, previous: prev } = overview.kpis;
  const vs = periodLabel(overview.window.range);
  const found: (InsightItem & { weight: number })[] = [];
  if (cur.sessions < MIN_SESSIONS) return [];

  const sessionChange = change(cur.sessions, prev.sessions);
  if (sessionChange !== null && prev.sessions >= MIN_SESSIONS && Math.abs(sessionChange) >= 0.15) {
    const up = sessionChange > 0;
    found.push({
      weight: Math.abs(sessionChange),
      kind: "traffic",
      severity: up ? "info" : Math.abs(sessionChange) >= 0.3 ? "critical" : "watch",
      title: up ? `Sessions up ${signed(sessionChange)} vs the ${vs}` : `Sessions down ${signed(sessionChange)} vs the ${vs}`,
      summary: up ? "Traffic volume grew meaningfully. Check whether conversion rate held, since new traffic is often lower intent." : "Traffic volume dropped meaningfully. Identify which acquisition channel accounts for the loss before changing on-site content.",
      evidence: `${cur.sessions.toLocaleString()} sessions vs ${prev.sessions.toLocaleString()}; conversion rate ${pct(cur.conversionRate)} vs ${pct(prev.conversionRate)}.`,
      recommendation: up ? "Compare conversion rate by channel to confirm the extra traffic is qualified." : "Review the channel table for the largest absolute decline and check tracking on that source first.",
    });
  }

  const movers = overview.channels
    .filter(c => Math.max(c.sessions, c.prevSessions) >= MIN_SEGMENT_SESSIONS)
    .map(c => ({ ...c, delta: c.sessions - c.prevSessions }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const mover = movers[0];
  // Without a comparable previous period every channel "moves"; that's noise, not a finding.
  if (mover && prev.sessions >= MIN_SESSIONS && cur.sessions > 0 && Math.abs(mover.delta) / cur.sessions >= 0.05) {
    const rel = change(mover.sessions, mover.prevSessions);
    found.push({
      weight: Math.abs(mover.delta) / cur.sessions,
      kind: "acquisition",
      severity: mover.delta < 0 ? "watch" : "info",
      title: `${mover.channel} is the biggest mover (${mover.delta > 0 ? "+" : ""}${mover.delta.toLocaleString()} sessions)`,
      summary: `${mover.channel} explains more of the change in traffic than any other channel.`,
      evidence: `${mover.sessions.toLocaleString()} sessions vs ${mover.prevSessions.toLocaleString()}${rel !== null ? ` (${signed(rel)})` : ""}; now ${pct(mover.share)} of all sessions.`,
      recommendation: mover.delta < 0 ? `Check campaigns, rankings or referral links feeding ${mover.channel}.` : `Double down on what is driving ${mover.channel}, and watch its bounce rate (${pct(mover.bounceRate)}).`,
    });
  }

  const qualified = overview.channels.filter(c => c.sessions >= MIN_SEGMENT_SESSIONS);
  const best = [...qualified].sort((a, b) => b.conversionRate - a.conversionRate)[0];
  if (best && cur.conversionRate > 0 && best.conversionRate >= cur.conversionRate * 1.4 && qualified.length > 1) {
    found.push({
      weight: best.conversionRate / cur.conversionRate - 1,
      kind: "conversion",
      severity: "info",
      title: `${best.channel} converts ${(best.conversionRate / cur.conversionRate).toFixed(1)}× the site average`,
      summary: `Sessions from ${best.channel} convert well above average but make up ${pct(best.share)} of traffic.`,
      evidence: `${pct(best.conversionRate)} conversion rate on ${best.sessions.toLocaleString()} sessions vs ${pct(cur.conversionRate)} site-wide.`,
      recommendation: `Treat ${best.channel} as a priority acquisition channel and look at which landing pages its visitors enter on.`,
    });
  }

  const leaky = overview.topPages.filter(p => p.views >= MIN_SEGMENT_SESSIONS && p.exitRate >= 0.45).sort((a, b) => b.views * b.exitRate - a.views * a.exitRate)[0];
  if (leaky) {
    found.push({
      weight: leaky.exitRate * (leaky.views / Math.max(1, cur.pageViews)) * 3,
      kind: "content",
      severity: leaky.exitRate >= 0.6 ? "watch" : "info",
      title: `${leaky.path} loses ${pct(leaky.exitRate)} of its viewers`,
      summary: "A high-traffic page is a common last stop. If it is not a natural end point, visitors are not finding a next step.",
      evidence: `${leaky.views.toLocaleString()} views, exit rate ${pct(leaky.exitRate)}, avg. scroll ${leaky.avgScroll}%.`,
      recommendation: "Add a clear next action above the fold-out point where scroll depth drops, then compare exit rate next period.",
    });
  }

  const desktop = overview.devices.find(d => d.device === "Desktop");
  const mobile = overview.devices.find(d => d.device === "Mobile");
  if (desktop && mobile && desktop.sessions >= MIN_SEGMENT_SESSIONS && mobile.sessions >= MIN_SEGMENT_SESSIONS && desktop.conversionRate > 0 && mobile.conversionRate < desktop.conversionRate * 0.6) {
    found.push({
      weight: 1 - mobile.conversionRate / desktop.conversionRate,
      kind: "experience",
      severity: mobile.share >= 0.4 ? "critical" : "watch",
      title: `Mobile converts at ${(mobile.conversionRate / desktop.conversionRate * 100).toFixed(0)}% of desktop`,
      summary: "A large device gap usually points to friction in the mobile journey (forms, load time, layout) rather than lower intent.",
      evidence: `Mobile ${pct(mobile.conversionRate)} on ${mobile.sessions.toLocaleString()} sessions vs desktop ${pct(desktop.conversionRate)} on ${desktop.sessions.toLocaleString()}.`,
      recommendation: "Walk through the main conversion path on a phone and test the form and CTA placement.",
    });
  }

  const bounceDelta = cur.bounceRate - prev.bounceRate;
  if (prev.sessions >= MIN_SESSIONS && Math.abs(bounceDelta) >= 0.04) {
    found.push({
      weight: Math.abs(bounceDelta) * 4,
      kind: "engagement",
      severity: bounceDelta > 0 ? "watch" : "info",
      title: `Bounce rate ${bounceDelta > 0 ? "rose" : "fell"} ${(Math.abs(bounceDelta) * 100).toFixed(1)} pts`,
      summary: bounceDelta > 0 ? "More sessions are ending after a single page with no interaction." : "More sessions are engaging beyond the first page.",
      evidence: `${pct(cur.bounceRate)} vs ${pct(prev.bounceRate)} in the ${vs}.`,
      recommendation: bounceDelta > 0 ? "Check which channel's bounce rate moved; new low-intent traffic is the usual cause." : "Note what changed (content, campaigns) so the improvement can be repeated.",
    });
  }

  return found.sort((a, b) => b.weight - a.weight).slice(0, 3).map(({ weight: _weight, ...item }) => item);
}

function contentToString(content: unknown) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(item => (typeof item === "string" ? item : (item as { text?: string }).text ?? "")).join("\n");
  return "";
}

async function generateWithModel(overview: Overview, ruleFindings: InsightItem[]): Promise<InsightItem[] | null> {
  if (!ENV.forgeApiKey || !ENV.forgeApiUrl) return null;
  const snapshot = {
    window: overview.window,
    kpis: overview.kpis,
    channels: overview.channels,
    devices: overview.devices,
    topPages: overview.topPages,
    topEvents: overview.topEvents,
    precomputedFindings: ruleFindings,
  };
  try {
    const response = await invokeLLM({
      model: "gpt-5-mini",
      maxTokens: 1200,
      messages: [
        { role: "system", content: "You are a senior web analyst. Use ONLY numbers present in the provided JSON; never invent figures, dates or segments. Rates are fractions (0.05 = 5%). Do not score leads. Prefer findings with enough volume to be meaningful and say so when a sample is small. Return only the requested JSON." },
        { role: "user", content: `Analyze this period-over-period snapshot and return up to three actionable insights. Each 'evidence' must quote the specific numbers used.\n\n${JSON.stringify(snapshot)}` },
      ],
      responseFormat: {
        type: "json_schema",
        json_schema: {
          name: "visitor_signal_insights",
          strict: true,
          schema: {
            type: "object",
            properties: {
              insights: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    kind: { type: "string" },
                    severity: { type: "string", enum: ["info", "watch", "critical"] },
                    title: { type: "string" },
                    summary: { type: "string" },
                    evidence: { type: "string" },
                    recommendation: { type: "string" },
                  },
                  required: ["kind", "severity", "title", "summary", "evidence", "recommendation"],
                  additionalProperties: false,
                },
              },
            },
            required: ["insights"],
            additionalProperties: false,
          },
        },
      },
    });
    const parsed = JSON.parse(contentToString(response.choices[0]?.message?.content)) as { insights?: InsightItem[] };
    const valid = (parsed.insights ?? [])
      .filter(item => item.title && item.summary && item.evidence && item.recommendation && ["info", "watch", "critical"].includes(item.severity))
      .slice(0, 3);
    return valid.length ? valid : null;
  } catch (error) {
    console.warn("[Insights] model generation failed, using rule-based findings", error);
    return null;
  }
}

async function generate(overview: Overview) {
  const rules = buildRuleInsights(overview);
  if (!rules.length && overview.kpis.current.sessions < MIN_SESSIONS) return { source: "insufficient-data" as const, items: [] };
  const fromModel = await generateWithModel(overview, rules);
  return fromModel ? { source: "model" as const, items: fromModel } : { source: "rules" as const, items: rules };
}

export async function getInsights(forceRefresh = false): Promise<InsightsResult> {
  const db = await getDb();
  const overview = await getAnalyticsOverview("7d");
  const now = new Date();

  if (!db) {
    const { source, items } = await generate(overview);
    return { isSample: true, source, generatedAt: now.toISOString(), items: items.map((item, index) => ({ ...item, id: index + 1 })) };
  }

  const latest = await db.select().from(insights).orderBy(desc(insights.generatedAt), desc(insights.id)).limit(3);
  const age = latest[0] ? now.getTime() - latest[0].generatedAt.getTime() : Infinity;
  const cached = (): InsightsResult => ({
    isSample: false,
    source: latest[0]?.model === "rules" ? "rules" : "model",
    generatedAt: latest[0]!.generatedAt.toISOString(),
    items: latest.filter(row => row.generatedAt.getTime() === latest[0]!.generatedAt.getTime()).map(row => ({ id: row.id, kind: row.kind, severity: row.severity, title: row.title, summary: row.summary, evidence: row.evidence, recommendation: row.recommendation })),
  });
  if (latest.length && (age < MIN_REFRESH_MS || (!forceRefresh && age < CACHE_MS))) return cached();

  const { source, items } = await generate(overview);
  if (source === "insufficient-data") return { isSample: false, source, generatedAt: now.toISOString(), items: [] };
  const generatedAt = new Date(Math.floor(now.getTime() / 1000) * 1000);
  for (const item of items) {
    await db.insert(insights).values({ ...item, model: source === "model" ? "gpt-5-mini" : "rules", generatedAt, expiresAt: new Date(generatedAt.getTime() + CACHE_MS) });
  }
  return { isSample: false, source, generatedAt: generatedAt.toISOString(), items: items.map((item, index) => ({ ...item, id: index + 1 })) };
}
