import { ErrorPanel, Panel, PanelHeader, SampleBanner, ShareBar, Skeleton, palette } from "@/components/analytics/primitives";
import { trpc } from "@/lib/trpc";
import { RANGE_LABELS, formatNumber, formatPercent, type Range } from "@/lib/format";
import { BookOpenCheck, LogOut, Repeat2, Sparkles, Target, UserCheck } from "lucide-react";

const ICONS = { converters: Target, returners: Repeat2, deepReaders: BookOpenCheck, identified: UserCheck, newcomers: Sparkles, bounced: LogOut } as const;
const COLORS = { converters: palette.pink, returners: palette.indigo, deepReaders: palette.teal, identified: palette.amber, newcomers: "#6fb7f0", bounced: palette.muted } as const;

export default function SegmentsPage({ range }: { range: Range }) {
  const query = trpc.analytics.segments.useQuery({ range }, { placeholderData: previous => previous });
  const data = query.data;

  return (
    <div className="space-y-5 p-5 md:p-8">
      {data?.isSample && <SampleBanner />}
      <Panel>
        <PanelHeader
          title="Behavioral segments"
          detail={data ? `${formatNumber(data.activeVisitors)} visitors with a session in the ${RANGE_LABELS[range].long.toLowerCase()} · segments overlap` : "Loading…"}
          info="Segments are rule-based groupings of observed behavior, not lead scores. One visitor can belong to several segments, so shares don’t add up to 100%."
        />
        {query.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div>
        ) : query.error && !data ? (
          <ErrorPanel message={query.error.message} onRetry={() => query.refetch()} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data?.segments.map(segment => {
              const Icon = ICONS[segment.key as keyof typeof ICONS] ?? Target;
              const color = COLORS[segment.key as keyof typeof COLORS] ?? palette.teal;
              return (
                <div key={segment.key} className="rounded-xl border border-white/[0.07] bg-[#10171d] p-5">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ backgroundColor: `${color}18`, color }}><Icon className="h-4 w-4" /></span>
                    <h3 className="font-display text-[15px] font-semibold text-[#e7efeb]">{segment.name}</h3>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-3xl font-semibold tabular-nums tracking-[-0.04em] text-[#f0f4f1]">{formatNumber(segment.count)}</span>
                    <span className="text-sm font-semibold tabular-nums" style={{ color }}>{formatPercent(segment.share)}</span>
                  </div>
                  <div className="mt-3"><ShareBar value={segment.share} color={color} /></div>
                  <p className="mt-3 text-xs leading-5 text-[#7b8991]">{segment.description}</p>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
      <Panel>
        <PanelHeader title="How to use segments" />
        <div className="grid gap-4 text-xs leading-5 text-[#89969d] md:grid-cols-3">
          <div className="rounded-xl border border-white/[0.06] bg-[#10161b] p-4"><span className="mb-2 block font-semibold text-[#74d6c3]">Size the opportunity</span>Compare Converters with Engaged returners: returners who haven’t converted yet are the most reachable audience.</div>
          <div className="rounded-xl border border-white/[0.06] bg-[#10161b] p-4"><span className="mb-2 block font-semibold text-[#8b9cf5]">Diagnose content</span>A high Bouncer share alongside few Deep readers points at landing-page relevance, not traffic volume.</div>
          <div className="rounded-xl border border-white/[0.06] bg-[#10161b] p-4"><span className="mb-2 block font-semibold text-[#e6b87a]">Activate downstream</span>Send the underlying events to your CRM via Integrations; scoring and outreach belong to downstream systems.</div>
        </div>
      </Panel>
    </div>
  );
}
