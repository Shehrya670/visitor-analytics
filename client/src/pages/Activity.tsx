import { EmptyState, ErrorPanel, Panel, PanelHeader, SampleBanner, Skeleton } from "@/components/analytics/primitives";
import { trpc } from "@/lib/trpc";
import { formatClock, formatNumber, timeAgo, type RouterOutputs } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Activity, Eye, Pause, Play, Radio, Target, UserRound, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import { categoryClass } from "./Overview";

export type ActivityItem = RouterOutputs["analytics"]["activity"]["items"][number];

const FILTERS = [
  { key: "all", label: "Everything" },
  { key: "pageview", label: "Page views" },
  { key: "conversion", label: "Conversions" },
  { key: "intent", label: "Intent" },
  { key: "engagement", label: "Engagement" },
  { key: "identity", label: "Identity" },
];

export function ActivityRow({ item, onSelectVisitor, showVisitor = true }: { item: ActivityItem; onSelectVisitor?: (id: number) => void; showVisitor?: boolean }) {
  const Icon = item.kind === "pageview" ? Eye : item.category === "conversion" ? Target : item.category === "identity" ? UserRound : Zap;
  return (
    <div className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className={cn("mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl", categoryClass(item.category))}><Icon className="h-3.5 w-3.5" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {showVisitor && (
            <button onClick={() => onSelectVisitor?.(item.visitorId)} className="truncate text-sm font-medium text-[#dce3e0] hover:text-[#74d6c3] hover:underline">{item.visitorLabel}</button>
          )}
          <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-[#9aa6ae]">{item.kind === "pageview" ? "page_view" : item.name}</span>
        </div>
        <p className="mt-1 truncate text-xs text-[#737f88]">
          {item.path && <span className="font-mono text-[#8b98a0]">{item.path}</span>}
          {item.detail && <span> · {item.detail}</span>}
        </p>
      </div>
      <span className="shrink-0 text-[11px] tabular-nums text-[#66737d]" title={new Date(item.at).toLocaleString()}>{formatClock(item.at)}</span>
    </div>
  );
}

export default function ActivityPage({ onSelectVisitor }: { onSelectVisitor: (id: number) => void }) {
  const [filter, setFilter] = useState("all");
  const [paused, setPaused] = useState(false);
  const query = trpc.analytics.activity.useQuery({ limit: 60, category: filter }, { refetchInterval: paused ? false : 10_000, placeholderData: previous => previous });
  const data = query.data;
  const health = data?.health;
  const lastHitMinutes = health?.lastHitAt ? (Date.now() - new Date(health.lastHitAt).getTime()) / 60_000 : Infinity;
  const live = lastHitMinutes < 15;

  const grouped = useMemo(() => {
    const groups: { label: string; items: ActivityItem[] }[] = [];
    for (const item of data?.items ?? []) {
      const date = new Date(item.at);
      const label = date.toDateString() === new Date().toDateString() ? "Today" : date.toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });
      const last = groups[groups.length - 1];
      if (last?.label === label) last.items.push(item);
      else groups.push({ label, items: [item] });
    }
    return groups;
  }, [data]);

  return (
    <div className="space-y-5 p-5 md:p-8">
      {data?.isSample && <SampleBanner />}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <HealthTile label="Active sessions" value={health ? formatNumber(health.activeSessions) : "—"} hint="Hit in the last 30 min" />
        <HealthTile label="Page views · last hour" value={health ? formatNumber(health.pageViewsLastHour) : "—"} />
        <HealthTile label="Events · last hour" value={health ? formatNumber(health.eventsLastHour) : "—"} />
        <HealthTile label="Last hit received" value={health ? timeAgo(health.lastHitAt) : "—"} hint={health?.lastHitAt ? new Date(health.lastHitAt).toLocaleString() : "No data yet"} tone={live ? "good" : health?.lastHitAt ? "warn" : undefined} />
      </div>

      <Panel>
        <PanelHeader
          title="Event stream"
          detail={paused ? "Paused. New activity will appear when you resume." : "Newest first · refreshes every 10 seconds"}
          action={
            <div className="flex items-center gap-2">
              <span className={cn("flex items-center gap-1.5 text-xs", live && !paused ? "text-[#74d6c3]" : "text-[#7d8a93]")}>
                <Radio className="h-3.5 w-3.5" /> {paused ? "Paused" : live ? "Live" : "Idle"}
              </span>
              <button onClick={() => setPaused(value => !value)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#aeb9bd] hover:border-white/20 hover:text-white">
                {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}{paused ? "Resume" : "Pause"}
              </button>
            </div>
          }
        />
        <div className="mb-5 flex flex-wrap gap-1.5">
          {FILTERS.map(item => (
            <button key={item.key} onClick={() => setFilter(item.key)} className={cn("rounded-lg border px-3 py-1.5 text-xs font-medium transition", filter === item.key ? "border-[#74d6c3]/35 bg-[#74d6c3]/10 text-[#74d6c3]" : "border-white/[0.08] text-[#82909a] hover:border-white/20 hover:text-white")}>{item.label}</button>
          ))}
        </div>
        {query.isLoading ? (
          <div className="space-y-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : query.error && !data ? (
          <ErrorPanel message={query.error.message} onRetry={() => query.refetch()} />
        ) : grouped.length === 0 ? (
          <EmptyState icon={Activity} title="No activity to show">{filter === "all" ? "Once the tracker is installed, page views and events appear here in real time." : "Nothing in this category recently. Try another filter."}</EmptyState>
        ) : (
          <div className="space-y-6">
            {grouped.map(group => (
              <div key={group.label}>
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#5f6c76]">{group.label}</p>
                <div className="divide-y divide-white/[0.06]">{group.items.map(item => <ActivityRow key={item.id} item={item} onSelectVisitor={onSelectVisitor} />)}</div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function HealthTile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "good" | "warn" }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#151c23] p-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#83919a]">{label}</p>
      <p className={cn("mt-2 font-display text-2xl font-semibold tabular-nums", tone === "good" ? "text-[#74d6c3]" : tone === "warn" ? "text-[#e6b87a]" : "text-[#f0f4f2]")}>{value}</p>
      {hint && <p className="mt-1 truncate text-[11px] text-[#5f6c76]" title={hint}>{hint}</p>}
    </div>
  );
}
