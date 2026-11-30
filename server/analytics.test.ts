import { describe, expect, it } from "vitest";
import { classifyChannel } from "./lib/channel";
import { getAnalyticsOverview, listVisitors, visitorStatus, windowFor, type Overview } from "./analytics";
import { buildRuleInsights } from "./insights";
import { sampleOverview } from "./sampleData";

describe("channel attribution", () => {
  const cases: [string, string | undefined, string][] = [
    ["https://site.com/", undefined, "Direct"],
    ["https://site.com/", "https://site.com/other", "Direct"],
    ["https://site.com/", "https://www.google.com/", "Organic search"],
    ["https://site.com/", "https://duckduckgo.com/", "Organic search"],
    ["https://site.com/?gclid=abc", "https://www.google.com/", "Paid search"],
    ["https://site.com/?utm_medium=cpc&utm_source=google", undefined, "Paid search"],
    ["https://site.com/?utm_medium=email", undefined, "Email"],
    ["https://site.com/?utm_medium=paid_social", undefined, "Social"],
    ["https://site.com/", "https://l.instagram.com/", "Social"],
    ["https://site.com/", "https://t.co/xyz", "Social"],
    ["https://site.com/", "https://news.ycombinator.com/", "Referral"],
    ["https://site.com/", "https://notgoogle.example/", "Referral"],
  ];
  it.each(cases)("%s from %s → %s", (url, referrer, expected) => {
    expect(classifyChannel(url, referrer)).toBe(expected);
  });
});

describe("windows and status", () => {
  it("builds equal-length current and previous windows", () => {
    const w = windowFor("7d", Date.UTC(2026, 10, 30, 12));
    expect(w.end - w.start).toBe(7 * 86400);
    expect(w.start - w.prevStart).toBe(7 * 86400);
    expect(w.buckets).toBe(7);
  });

  it("derives visitor status with activity taking precedence", () => {
    const now = Date.now();
    expect(visitorStatus(new Date(now - 5 * 60_000), 1, now)).toBe("active");
    expect(visitorStatus(new Date(now - 3 * 3600_000), 1, now)).toBe("new");
    expect(visitorStatus(new Date(now - 3 * 3600_000), 4, now)).toBe("returning");
  });
});

describe("sample mode (no database)", () => {
  it("serves internally consistent, clearly flagged sample data", async () => {
    const overview = await getAnalyticsOverview("7d");
    expect(overview.isSample).toBe(true);
    expect(overview.series).toHaveLength(7);
    const { current } = overview.kpis;
    expect(current.newVisitors + current.returningVisitors).toBe(current.visitors);
    expect(current.conversionRate).toBeGreaterThan(0);
    expect(current.conversionRate).toBeLessThan(1);
    expect(overview.series.reduce((sum, point) => sum + point.sessions, 0)).toBe(current.sessions);
  });

  it("applies search and status filters to sample visitors", async () => {
    const result = await listVisitors("northstar", "all");
    expect(result.isSample).toBe(true);
    expect(result.rows.map(row => row.label)).toEqual(["Avery Morgan"]);
    const active = await listVisitors("", "active");
    expect(active.rows.every(row => row.status === "active")).toBe(true);
  });
});

describe("rule-based insights", () => {
  const base = (): Overview => JSON.parse(JSON.stringify(sampleOverview("7d")));

  it("stays silent when there is too little data", () => {
    const overview = base();
    overview.kpis.current.sessions = 12;
    expect(buildRuleInsights(overview)).toEqual([]);
  });

  it("flags a large traffic drop with the numbers it is based on", () => {
    const overview = base();
    overview.kpis.previous.sessions = 2000;
    overview.kpis.current.sessions = 1000;
    const findings = buildRuleInsights(overview);
    const traffic = findings.find(item => item.kind === "traffic");
    expect(traffic?.severity).toBe("critical");
    expect(traffic?.evidence).toContain("1,000");
    expect(traffic?.evidence).toContain("2,000");
  });

  it("does not report channel movers when there is no comparable previous period", () => {
    const overview = base();
    overview.kpis.previous.sessions = 0;
    overview.channels = overview.channels.map(channel => ({ ...channel, prevSessions: 0 }));
    expect(buildRuleInsights(overview).some(item => item.kind === "acquisition")).toBe(false);
  });

  it("returns at most three findings", () => {
    expect(buildRuleInsights(base()).length).toBeLessThanOrEqual(3);
  });
});
