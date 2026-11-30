import { trpc } from "@/lib/trpc";
import { timeAgo } from "@/lib/format";
import { AlertTriangle, BrainCircuit, CheckCircle2, Info, RefreshCw, Siren } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "./analytics/primitives";

const tone = {
  info: { icon: Info, color: "#8b9cf5", bg: "#8b9cf515", label: "Observation" },
  watch: { icon: AlertTriangle, color: "#e6b87a", bg: "#e6b87a15", label: "Watch" },
  critical: { icon: Siren, color: "#e785a2", bg: "#e785a215", label: "Act now" },
} as const;

const SOURCE_LABEL = { model: "AI analysis · grounded in rule checks", rules: "Rule-based analysis", "insufficient-data": "Waiting for data" } as const;

export default function InsightsCard() {
  const utils = trpc.useUtils();
  const insightsQuery = trpc.insights.list.useQuery(undefined, { staleTime: 5 * 60_000 });
  const refresh = trpc.insights.refresh.useMutation({
    onSuccess: data => utils.insights.list.setData(undefined, data),
    onError: error => toast.error(error.message),
  });
  const data = insightsQuery.data;
  const items = data?.items ?? [];

  return (
    <section className="rounded-2xl border border-[#8b9cf5]/20 bg-gradient-to-br from-[#8b9cf5]/[0.07] via-[#151c23] to-[#151c23] p-5 md:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-[#8b9cf5]/15 text-[#b8c1ff]"><BrainCircuit className="h-5 w-5" /></div>
          <div>
            <h2 className="font-display text-[15px] font-semibold text-[#edf1ff]">What changed this week</h2>
            <p className="mt-1 text-xs text-[#8d98aa]">
              {data ? `${SOURCE_LABEL[data.source]} · last 7 days vs previous 7 · ${timeAgo(data.generatedAt)}` : "Analysing the last 7 days…"}
            </p>
          </div>
        </div>
        <button onClick={() => refresh.mutate()} disabled={refresh.isPending} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-[#aeb9c9] transition hover:border-[#8b9cf5]/40 hover:text-[#dfe3ff] disabled:opacity-60">
          <RefreshCw className={`h-3.5 w-3.5 ${refresh.isPending ? "animate-spin" : ""}`} />
          {refresh.isPending ? "Analysing" : "Re-run analysis"}
        </button>
      </div>

      {insightsQuery.isLoading ? (
        <div className="grid gap-3 lg:grid-cols-3">{[1, 2, 3].map(item => <Skeleton key={item} className="h-40" />)}</div>
      ) : insightsQuery.error ? (
        <p className="text-sm text-[#e8b3c3]">Couldn’t load insights: {insightsQuery.error.message}</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/[0.08] px-4 py-6 text-center text-sm text-[#8994a3]">
          {data?.source === "insufficient-data" ? "Not enough traffic yet. Insights need at least 30 sessions in the last 7 days so changes aren’t just noise." : "Nothing notable: no metric moved beyond its threshold this week."}
        </p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-3">
          {items.map((insight, index) => {
            const config = tone[insight.severity] ?? tone.info;
            const Icon = config.icon;
            return (
              <article key={`${insight.id}-${index}`} className="flex flex-col rounded-xl border border-white/[0.07] bg-[#10171d]/70 p-4">
                <span className="mb-3 inline-flex w-fit items-center gap-1.5 rounded-full px-2 py-1 text-[9px] font-semibold uppercase tracking-[0.14em]" style={{ color: config.color, backgroundColor: config.bg }}>
                  <Icon className="h-3 w-3" /> {config.label}
                </span>
                <h3 className="text-sm font-semibold leading-5 text-[#e1e8e5]">{insight.title}</h3>
                <p className="mt-2 text-xs leading-5 text-[#89969e]">{insight.summary}</p>
                <div className="mt-auto border-t border-white/[0.06] pt-3">
                  <p className="mt-3 text-[10px] font-semibold uppercase tracking-[0.13em] text-[#687680]">Evidence</p>
                  <p className="mt-1 text-[11px] leading-5 tabular-nums text-[#a8b4b7]">{insight.evidence}</p>
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-5 text-[#74d6c3]"><CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" />{insight.recommendation}</p>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="mt-4 text-[10px] text-[#667681]">Findings are directional observations for an operator to verify, not lead scores or automated decisions.</p>
    </section>
  );
}
