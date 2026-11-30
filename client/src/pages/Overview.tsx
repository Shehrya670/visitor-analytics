import InsightsCard from "@/components/InsightsCard";
import { DeltaBadge, EmptyState, ErrorPanel, KpiCard, Panel, PanelHeader, SampleBanner, ShareBar, Skeleton, palette, tdNum, thClass } from "@/components/analytics/primitives";
import { trpc } from "@/lib/trpc";
import { RANGE_LABELS, formatBucket, formatCompact, formatDateTime, formatDecimal, formatDuration, formatNumber, formatPercent, type Range, type RouterOutputs } from "@/lib/format";
import { cn } from "@/lib/utils";
import { BarChart3, Clock3, Code2, Gauge, LogOut, MousePointerClick, Target, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLocation } from "wouter";

type Overview = RouterOutputs["analytics"]["overview"];
type Metric = "visitors" | "sessions" | "pageViews" | "conversions";

const METRICS: { key: Metric; label: string; prev: "prevVisitors" | "prevSessions" | "prevPageViews" | "prevConversions"; color: string }[] = [
  { key: "visitors", label: "Visitors", prev: "prevVisitors", color: palette.teal },
  { key: "sessions", label: "Sessions", prev: "prevSessions", color: palette.indigo },
  { key: "pageViews", label: "Page views", prev: "prevPageViews", color: palette.amber },
  { key: "conversions", label: "Conversions", prev: "prevConversions", color: palette.pink },
];

const CHANNEL_COLORS: Record<string, string> = {
  "Organic search": palette.teal,
  Direct: palette.indigo,
  Referral: palette.amber,
  Social: palette.pink,
  "Paid search": "#6fb7f0",
  Email: "#b49cf5",
  Display: "#9fb6a8",
};

export default function OverviewPage({ range }: { range: Range }) {
  const query = trpc.analytics.overview.useQuery({ range }, { refetchInterval: 60_000, placeholderData: previous => previous });
  const data = query.data;
  const [, setLocation] = useLocation();

  if (query.isLoading) return <OverviewSkeleton />;
  if (query.error && !data) return <div className="p-5 md:p-9"><ErrorPanel message={query.error.message} onRetry={() => query.refetch()} /></div>;
  if (!data) return null;

  const { current: cur, previous: prev } = data.kpis;
  const vs = RANGE_LABELS[range].previous;

  return (
    <div className={cn("space-y-5 p-5 md:p-8", query.isFetching && "opacity-[0.97]")}>
      {data.isSample && <SampleBanner />}
      {!data.hasData && (
        <Panel>
          <EmptyState
            icon={Code2}
            title="No traffic recorded yet"
            action={<div className="flex gap-2"><button onClick={() => setLocation("/settings")} className="rounded-lg bg-[#74d6c3] px-3 py-2 text-xs font-semibold text-[#10201e] hover:bg-[#a4ebdd]">Register a site</button><button onClick={() => setLocation("/docs")} className="rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-[#b6c1c6] hover:border-white/20">Installation guide</button></div>}
          >
            Register your website to get a site key, add the tracking snippet, and metrics will appear here within seconds of the first visit.
          </EmptyState>
        </Panel>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        <KpiCard label="Visitors" value={formatCompact(cur.visitors)} current={cur.visitors} previous={prev.visitors} previousLabel={vs} icon={Users} accent={palette.teal}
          info="Distinct visitors (browser identifiers) with at least one session that started in the window."
          footnote={`${formatNumber(cur.newVisitors)} new · ${formatNumber(cur.returningVisitors)} returning`} />
        <KpiCard label="Sessions" value={formatCompact(cur.sessions)} current={cur.sessions} previous={prev.sessions} previousLabel={vs} icon={MousePointerClick} accent={palette.indigo}
          info="A session is continuous activity with no gap longer than 30 minutes."
          footnote={`${formatDecimal(cur.pagesPerSession, 1)} pages per session`} />
        <KpiCard label="Conversion rate" value={formatPercent(cur.conversionRate)} current={cur.conversionRate} previous={prev.conversionRate} kind="points" previousLabel={vs} icon={Target} accent={palette.pink}
          info="Share of sessions with at least one event in the “conversion” category. Change is shown in percentage points."
          footnote={`${formatNumber(cur.conversions)} conversion events`} />
        <KpiCard label="Bounce rate" value={formatPercent(cur.bounceRate)} current={cur.bounceRate} previous={prev.bounceRate} kind="points" goodWhen="down" previousLabel={vs} icon={LogOut} accent={palette.amber}
          info="Share of sessions with one page view or fewer and no tracked interaction event. Lower is better." />
        <KpiCard label="Avg. session" value={formatDuration(cur.avgSessionSeconds)} current={cur.avgSessionSeconds} previous={prev.avgSessionSeconds} previousLabel={vs} icon={Clock3} accent={palette.teal}
          info="Mean session duration: the longer of the server-measured first-to-last-hit time and the engaged (visible-tab) time reported for its pages." />
        <KpiCard label="Page views" value={formatCompact(cur.pageViews)} current={cur.pageViews} previous={prev.pageViews} previousLabel={vs} icon={BarChart3} accent={palette.indigo}
          info="Total page views recorded in the window, including repeat views." />
      </div>

      <TrendPanel data={data} range={range} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(300px,0.85fr)]">
        <ChannelsPanel data={data} />
        <AudiencePanel data={data} />
      </div>

      <InsightsCard />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.9fr)]">
        <TopPagesPanel data={data} />
        <TopEventsPanel data={data} />
      </div>

      <p className="text-[11px] leading-5 text-[#5f6c76]">
        Rolling window {formatDateTime(data.window.start)} – {formatDateTime(data.window.end)}, compared with the preceding window of equal length. Times are in your local timezone. Updated {formatDateTime(data.generatedAt)}.
      </p>
    </div>
  );
}

function TrendPanel({ data, range }: { data: Overview; range: Range }) {
  const [metric, setMetric] = useState<Metric>("visitors");
  const config = METRICS.find(item => item.key === metric)!;
  const chartData = useMemo(() => data.series.map(point => ({ label: formatBucket(point.t, data.window.bucket), t: point.t, current: point[config.key], previous: point[config.prev] })), [data, config]);
  const totals = useMemo(() => ({ current: chartData.reduce((s, p) => s + p.current, 0), previous: chartData.reduce((s, p) => s + p.previous, 0) }), [chartData]);

  return (
    <Panel>
      <PanelHeader
        title="Trend"
        detail={`${data.window.bucket === "hour" ? "Hourly" : "Daily"} ${config.label.toLowerCase()}, current vs ${RANGE_LABELS[range].previous}`}
        info="Buckets are equal slices of the rolling window. The dashed line is the same slice of the previous window, aligned by position."
        action={
          <div role="tablist" className="flex flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-[#10161c] p-1">
            {METRICS.map(item => (
              <button key={item.key} role="tab" aria-selected={metric === item.key} onClick={() => setMetric(item.key)} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition", metric === item.key ? "bg-white/10 text-white" : "text-[#83909a] hover:text-[#dbe3df]")}>
                {item.label}
              </button>
            ))}
          </div>
        }
      />
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="font-display text-2xl font-semibold tabular-nums text-[#f0f4f2]">{formatNumber(totals.current)}</span>
        <DeltaBadge current={totals.current} previous={totals.previous} />
        <span className="flex items-center gap-4 text-[11px] text-[#84919a]">
          <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ backgroundColor: config.color }} /> Current</span>
          <span className="flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-[#7c8892]" /> Previous</span>
        </span>
      </div>
      {metric === "visitors" && <p className="mb-2 text-[11px] text-[#5f6c76]">Bucket values count distinct visitors per bucket, so they add up to more than the window’s unique visitors.</p>}
      <div className="h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 6, right: 4, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={config.color} stopOpacity={0.26} />
                <stop offset="100%" stopColor={config.color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#ffffff0b" />
            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: "#687681", fontSize: 11 }} dy={8} interval="preserveStartEnd" minTickGap={18} />
            <YAxis axisLine={false} tickLine={false} tick={{ fill: "#687681", fontSize: 11 }} allowDecimals={false} width={48} tickFormatter={value => formatCompact(Number(value))} />
            <Tooltip content={<TrendTooltip metricLabel={config.label} bucket={data.window.bucket} />} cursor={{ stroke: "#ffffff22" }} />
            <Line type="monotone" dataKey="previous" stroke="#7c8892" strokeWidth={1.5} strokeDasharray="4 4" dot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey="current" stroke={config.color} strokeWidth={2.25} fill="url(#trendFill)" isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function TrendTooltip({ active, payload, metricLabel, bucket }: { active?: boolean; payload?: { payload: { t: string; current: number; previous: number } }[]; metricLabel: string; bucket: "hour" | "day" }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-white/10 bg-[#1d262e] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1.5 text-[#9aa6ae]">{bucket === "hour" ? formatDateTime(point.t) : new Date(point.t).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}</p>
      <p className="flex justify-between gap-6 text-[#eef3f0]"><span>{metricLabel}</span><span className="font-semibold tabular-nums">{formatNumber(point.current)}</span></p>
      <p className="flex justify-between gap-6 text-[#8d99a1]"><span>Previous period</span><span className="tabular-nums">{formatNumber(point.previous)}</span></p>
      <div className="mt-1 flex justify-end"><DeltaBadge current={point.current} previous={point.previous} /></div>
    </div>
  );
}

function ChannelsPanel({ data }: { data: Overview }) {
  const site = data.kpis.current;
  return (
    <Panel>
      <PanelHeader title="Acquisition channels" detail="Sessions by first-touch channel of the session" info="Channel is attributed when a session starts: UTM medium and ad click IDs first, then the referrer (search engines, social networks, email clients). No referrer means Direct." />
      {data.channels.length === 0 ? (
        <EmptyState icon={Gauge} title="No sessions in this window" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-b border-white/[0.06]">
                <th className={thClass}>Channel</th>
                <th className={cn(thClass, "text-right")}>Sessions</th>
                <th className={cn(thClass, "w-[22%] pl-4")}>Share</th>
                <th className={cn(thClass, "text-right")}>Change</th>
                <th className={cn(thClass, "text-right")}>Bounce</th>
                <th className={cn(thClass, "text-right")}>Conv. rate</th>
              </tr>
            </thead>
            <tbody>
              {data.channels.map(row => (
                <tr key={row.channel} className="border-b border-white/[0.05] last:border-0">
                  <td className="py-3 text-sm font-medium text-[#dbe3df]"><span className="mr-2 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: CHANNEL_COLORS[row.channel] ?? palette.muted }} />{row.channel}</td>
                  <td className={tdNum}>{formatNumber(row.sessions)}</td>
                  <td className="py-3 pl-4"><div className="flex items-center gap-2"><ShareBar value={row.share} color={CHANNEL_COLORS[row.channel] ?? palette.muted} /><span className="w-11 shrink-0 text-right text-xs tabular-nums text-[#8a97a0]">{formatPercent(row.share, 0)}</span></div></td>
                  <td className="py-3 text-right"><DeltaBadge current={row.sessions} previous={row.prevSessions} /></td>
                  <td className={cn(tdNum, row.sessions >= 20 && row.bounceRate > site.bounceRate * 1.25 && "text-[#e8a2b6]")}>{formatPercent(row.bounceRate)}</td>
                  <td className={cn(tdNum, row.sessions >= 20 && site.conversionRate > 0 && row.conversionRate >= site.conversionRate * 1.25 && "font-semibold text-[#74d6c3]")}>{formatPercent(row.conversionRate)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-white/[0.08] text-xs text-[#8a97a0]">
                <td className="pt-3 font-semibold">All channels</td>
                <td className="pt-3 text-right font-semibold tabular-nums">{formatNumber(site.sessions)}</td>
                <td />
                <td />
                <td className="pt-3 text-right tabular-nums">{formatPercent(site.bounceRate)}</td>
                <td className="pt-3 text-right tabular-nums">{formatPercent(site.conversionRate)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="mt-3 text-[11px] text-[#5f6c76]">Highlighted: conversion ≥ 1.25× or bounce ≥ 1.25× the site average, on channels with 20+ sessions.</p>
        </div>
      )}
    </Panel>
  );
}

function AudiencePanel({ data }: { data: Overview }) {
  const cur = data.kpis.current;
  const newShare = cur.visitors ? cur.newVisitors / cur.visitors : 0;
  return (
    <Panel className="space-y-6">
      <div>
        <PanelHeader title="New vs returning" info="New visitors were first seen inside this window; returning visitors were first seen earlier." />
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div style={{ width: `${newShare * 100}%`, backgroundColor: palette.amber }} />
          <div style={{ width: `${(1 - newShare) * 100}%`, backgroundColor: palette.indigo }} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
          <div><p className="flex items-center gap-1.5 text-[#8a97a0]"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.amber }} />New</p><p className="mt-1 font-display text-lg font-semibold tabular-nums text-[#eef3f0]">{formatNumber(cur.newVisitors)} <span className="text-xs font-normal text-[#76838c]">{formatPercent(newShare, 0)}</span></p></div>
          <div><p className="flex items-center gap-1.5 text-[#8a97a0]"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.indigo }} />Returning</p><p className="mt-1 font-display text-lg font-semibold tabular-nums text-[#eef3f0]">{formatNumber(cur.returningVisitors)} <span className="text-xs font-normal text-[#76838c]">{formatPercent(1 - newShare, 0)}</span></p></div>
        </div>
      </div>
      <div>
        <PanelHeader title="Devices" detail="Share of sessions and conversion rate" />
        {data.devices.length === 0 ? <p className="text-xs text-[#77858e]">No sessions in this window.</p> : (
          <div className="space-y-4">
            {data.devices.map(row => (
              <div key={row.device}>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-[#c3cdd0]">{row.device}</span>
                  <span className="tabular-nums text-[#8a97a0]"><span className="font-semibold text-[#e4ebe8]">{formatPercent(row.share, 0)}</span> · {formatPercent(row.conversionRate)} conv.</span>
                </div>
                <ShareBar value={row.share} color={palette.teal} />
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

function TopPagesPanel({ data }: { data: Overview }) {
  return (
    <Panel>
      <PanelHeader title="Top pages" detail="By page views in the window" info="Avg. time is engaged (visible-tab) time on the page. Exit rate = sessions that ended on the page ÷ its page views." />
      {data.topPages.length === 0 ? <EmptyState icon={BarChart3} title="No page views in this window" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-b border-white/[0.06]">
                <th className={thClass}>Page</th>
                <th className={cn(thClass, "text-right")}>Views</th>
                <th className={cn(thClass, "text-right")}>Visitors</th>
                <th className={cn(thClass, "text-right")}>Avg. time</th>
                <th className={cn(thClass, "text-right")}>Scroll</th>
                <th className={cn(thClass, "text-right")}>Entrances</th>
                <th className={cn(thClass, "text-right")}>Exit rate</th>
              </tr>
            </thead>
            <tbody>
              {data.topPages.map(row => (
                <tr key={row.path} className="border-b border-white/[0.05] last:border-0">
                  <td className="max-w-[260px] truncate py-3 font-mono text-[12px] text-[#d4ddd9]" title={row.path}>{row.path}</td>
                  <td className={tdNum}>{formatNumber(row.views)}</td>
                  <td className={tdNum}>{formatNumber(row.visitors)}</td>
                  <td className={tdNum}>{row.avgSeconds ? formatDuration(row.avgSeconds) : "—"}</td>
                  <td className={tdNum}>{row.avgScroll ? `${row.avgScroll}%` : "—"}</td>
                  <td className={tdNum}>{formatNumber(row.entrances)}</td>
                  <td className={cn(tdNum, row.views >= 20 && row.exitRate >= 0.5 && "text-[#e8a2b6]")}>{formatPercent(row.exitRate, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

const CATEGORY_STYLE: Record<string, string> = {
  conversion: "bg-[#e785a2]/12 text-[#eea3b8]",
  intent: "bg-[#8b9cf5]/12 text-[#b8c1ff]",
  engagement: "bg-[#74d6c3]/10 text-[#74d6c3]",
  identity: "bg-[#e6b87a]/12 text-[#e6b87a]",
};

export const categoryClass = (category: string) => CATEGORY_STYLE[category] ?? "bg-white/[0.06] text-[#9aa6ae]";

function TopEventsPanel({ data }: { data: Overview }) {
  return (
    <Panel>
      <PanelHeader title="Top events" detail="Custom events tracked with VisitorSignal.track()" info="Events in the “conversion” category drive the conversion-rate metric." />
      {data.topEvents.length === 0 ? (
        <EmptyState icon={Target} title="No custom events yet">Call <code className="font-mono text-[#74d6c3]">VisitorSignal.track(name, props, "conversion")</code> on key actions to measure conversions.</EmptyState>
      ) : (
        <table className="w-full text-left">
          <thead><tr className="border-b border-white/[0.06]"><th className={thClass}>Event</th><th className={cn(thClass, "text-right")}>Count</th><th className={cn(thClass, "text-right")}>Visitors</th></tr></thead>
          <tbody>
            {data.topEvents.map(row => (
              <tr key={`${row.name}-${row.category}`} className="border-b border-white/[0.05] last:border-0">
                <td className="py-3">
                  <p className="truncate font-mono text-[12px] text-[#d4ddd9]">{row.name}</p>
                  <span className={cn("mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium capitalize", categoryClass(row.category))}>{row.category}</span>
                </td>
                <td className={tdNum}>{formatNumber(row.count)}</td>
                <td className={tdNum}>{formatNumber(row.visitors)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5 p-5 md:p-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[132px]" />)}</div>
      <Skeleton className="h-[360px]" />
      <div className="grid gap-5 xl:grid-cols-2"><Skeleton className="h-[300px]" /><Skeleton className="h-[300px]" /></div>
    </div>
  );
}
