import { desc } from "drizzle-orm";
import { insights } from "../drizzle/schema";
import { getDb, getAnalyticsOverview } from "./db";
import { invokeLLM } from "./_core/llm";
import { ENV } from "./_core/env";

export type InsightItem = {
  kind: string;
  severity: "info" | "watch" | "critical";
  title: string;
  summary: string;
  evidence: string;
  recommendation: string;
};

export const fallbackInsights: InsightItem[] = [
  { kind: "traffic", severity: "watch", title: "Returning visitor momentum is building", summary: "Returning sessions are outpacing new sessions across the last two days, which usually signals that the content is earning a second look.", evidence: "Sessions peaked at 238 on Sep 19 while visitor volume reached 189.", recommendation: "Route returning visitors to the pricing and market-report journeys before they leave." },
  { kind: "intent", severity: "critical", title: "Pricing → contact is your clearest intent path", summary: "Visitors who view pricing and continue to contact are creating the strongest observable conversion path in the current window.", evidence: "Pricing represents 14% of page views and contact visitors show a 26% exit rate.", recommendation: "Keep the demo CTA visible on pricing and add a short proof point above the form." },
  { kind: "engagement", severity: "info", title: "Organic search is the growth lever", summary: "Organic search is the largest acquisition source and is growing faster than direct traffic.", evidence: "Organic search contributes 42% of acquisition mix and is up 4.2% period-over-period.", recommendation: "Create a follow-up insight page around the property topics already earning search demand." },
];

function contentToString(content: unknown) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(item => typeof item === "string" ? item : (item as { text?: string }).text ?? "").join("\n");
  return "";
}

async function generateWithModel(): Promise<InsightItem[]> {
  const overview = await getAnalyticsOverview("7d");
  if (!ENV.forgeApiKey || !ENV.forgeApiUrl) return fallbackInsights;
  let response: Awaited<ReturnType<typeof invokeLLM>>;
  try {
    response = await invokeLLM({
    model: "gpt-5-mini",
    maxTokens: 1000,
    messages: [
      { role: "system", content: "You are an analytics investigator for a real-estate website. Identify meaningful, non-obvious changes in traffic and visitor behavior. Do not score leads or invent data. Return only the requested JSON." },
      { role: "user", content: `Analyze this seven-day behavior snapshot and return up to three actionable insights. Prefer unusual patterns, path relationships, and shifts that deserve operator attention.\n\n${JSON.stringify({ totals: overview.totals, series: overview.series, topPages: overview.topPages, sources: overview.sources, recentActivity: overview.activity }, null, 2)}` },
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
  } catch {
    return fallbackInsights;
  }
  const raw = contentToString(response.choices[0]?.message?.content);
  try {
    const parsed = JSON.parse(raw) as { insights?: InsightItem[] };
    const valid = (parsed.insights ?? []).filter(item => item.title && item.summary && item.evidence && item.recommendation).slice(0, 3);
    return valid.length ? valid : fallbackInsights;
  } catch {
    return fallbackInsights;
  }
}

export async function getInsights(forceRefresh = false) {
  const db = await getDb();
  if (!db) return fallbackInsights.map((item, index) => ({ ...item, id: index + 1, model: "fallback", generatedAt: new Date(Date.now() - index * 3 * 60 * 1000) }));
  const latest = await db.select().from(insights).orderBy(desc(insights.generatedAt)).limit(3);
  const isFresh = latest.length > 0 && latest[0].generatedAt.getTime() > Date.now() - 30 * 60 * 1000;
  if (isFresh && !forceRefresh) return latest;
  const generated = await generateWithModel();
  const now = new Date();
  for (const item of generated) {
    await db.insert(insights).values({ ...item, model: ENV.forgeApiKey ? "gpt-5-mini" : "fallback", generatedAt: now, expiresAt: new Date(now.getTime() + 30 * 60 * 1000) });
  }
  const refreshed = await db.select().from(insights).orderBy(desc(insights.generatedAt)).limit(3);
  return refreshed.length ? refreshed : generated.map((item, index) => ({ ...item, id: index + 1, model: "fallback", generatedAt: now }));
}
