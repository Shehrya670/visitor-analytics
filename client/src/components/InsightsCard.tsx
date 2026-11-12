import { trpc } from "@/lib/trpc";
import { AlertTriangle, ArrowUpRight, BrainCircuit, CheckCircle2, RefreshCw, Sparkles } from "lucide-react";

const tone = {
  info: { icon: Sparkles, color: "#8b9cf5", bg: "#8b9cf515", label: "Signal" },
  watch: { icon: AlertTriangle, color: "#e6b87a", bg: "#e6b87a15", label: "Watch" },
  critical: { icon: ArrowUpRight, color: "#e785a2", bg: "#e785a215", label: "Priority" },
} as const;

function timeAgo(value: Date | string | undefined) {
  if (!value) return "just now";
  const minutes = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 60_000));
  return minutes < 60 ? `${minutes}m ago` : `${Math.round(minutes / 60)}h ago`;
}

export default function InsightsCard() {
  const utils = trpc.useUtils();
  const insightsQuery = trpc.insights.list.useQuery(undefined, { staleTime: 30 * 60 * 1000 });
  const refresh = trpc.insights.refresh.useMutation({ onSuccess: () => utils.insights.list.invalidate() });
  const items = insightsQuery.data ?? [];

  return <section className="rounded-2xl border border-[#8b9cf5]/20 bg-gradient-to-br from-[#8b9cf5]/[0.08] via-[#151c23] to-[#151c23] p-5 md:p-6"><div className="mb-5 flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-[#8b9cf5]/15 text-[#b8c1ff]"><BrainCircuit className="h-5 w-5" /></div><div><div className="flex items-center gap-2"><h2 className="font-display text-[15px] font-semibold text-[#edf1ff]">AI signal brief</h2><span className="rounded-full border border-[#8b9cf5]/25 bg-[#8b9cf5]/10 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.15em] text-[#b8c1ff]">gpt-5-mini</span></div><p className="mt-1 text-xs text-[#8d98aa]">Automatic pattern detection from your recent visitor behavior.</p></div></div><button onClick={() => refresh.mutate()} disabled={refresh.isPending} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-[#aeb9c9] transition hover:border-[#8b9cf5]/40 hover:text-[#dfe3ff] disabled:opacity-60"><RefreshCw className={`h-3.5 w-3.5 ${refresh.isPending ? "animate-spin" : ""}`} />{refresh.isPending ? "Analyzing" : "Refresh brief"}</button></div>{insightsQuery.isLoading ? <div className="grid gap-3 lg:grid-cols-3">{[1, 2, 3].map(item => <div key={item} className="h-36 animate-pulse rounded-xl bg-white/[0.04]" />)}</div> : <div className="grid gap-3 lg:grid-cols-3">{items.map((insight: any, index: number) => { const config = tone[insight.severity as keyof typeof tone] ?? tone.info; const Icon = config.icon; return <article key={`${insight.id ?? index}-${insight.title}`} className="rounded-xl border border-white/[0.07] bg-[#10171d]/70 p-4 transition hover:border-white/[0.15]"><div className="mb-3 flex items-center justify-between gap-2"><span className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: config.color, backgroundColor: config.bg }}><Icon className="h-3 w-3" /> {config.label}</span><span className="text-[10px] text-[#65727c]">{timeAgo(insight.generatedAt)}</span></div><h3 className="text-sm font-semibold leading-5 text-[#e1e8e5]">{insight.title}</h3><p className="mt-2 text-xs leading-5 text-[#89969e]">{insight.summary}</p><div className="mt-3 border-t border-white/[0.06] pt-3"><p className="text-[10px] font-semibold uppercase tracking-[0.13em] text-[#687680]">Evidence</p><p className="mt-1 text-[11px] leading-5 text-[#a8b4b7]">{insight.evidence}</p><p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5 text-[#74d6c3]"><CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />{insight.recommendation}</p></div></article>; })}</div>}{!items.length && !insightsQuery.isLoading && <p className="text-sm text-[#82909a]">No fresh patterns yet. Refresh after more traffic arrives.</p>}<p className="mt-4 text-[10px] text-[#667681]">AI highlights are directional observations, not lead scores or automated decisions.</p></section>;
}
