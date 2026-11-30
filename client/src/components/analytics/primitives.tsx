import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { computeDelta, type DeltaKind } from "@/lib/format";
import { ArrowDownRight, ArrowUpRight, FlaskConical, Info, Minus, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export const palette = {
  teal: "#74d6c3",
  indigo: "#8b9cf5",
  amber: "#e6b87a",
  pink: "#e785a2",
  muted: "#5d6b75",
};

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-white/[0.08] bg-[#151c23] p-5 md:p-6", className)}>{children}</section>;
}

export function PanelHeader({ title, detail, info, action }: { title: string; detail?: ReactNode; info?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="flex items-center gap-1.5 font-display text-[15px] font-semibold text-[#e7ecea]">
          {title}
          {info && <InfoTip>{info}</InfoTip>}
        </h2>
        {detail && <p className="mt-1 text-xs text-[#73818a]">{detail}</p>}
      </div>
      {action}
    </div>
  );
}

export function InfoTip({ children }: { children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="inline-grid h-4 w-4 place-items-center rounded-full text-[#66747e] transition hover:text-[#b9c4c9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#74d6c3]/50" aria-label="Metric definition">
          <Info className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs text-xs leading-5">{children}</TooltipContent>
    </Tooltip>
  );
}

/**
 * Period-over-period change badge. `goodWhen` sets the colour semantics:
 * a falling bounce rate is good news, a falling conversion rate is not.
 */
export function DeltaBadge({ current, previous, kind = "relative", goodWhen = "up", className }: { current: number; previous: number; kind?: DeltaKind; goodWhen?: "up" | "down"; className?: string }) {
  const delta = computeDelta(current, previous, kind);
  const flat = delta.comparable && Math.abs(delta.value) < (kind === "points" ? 0.0005 : 0.005);
  if (!delta.comparable || flat) {
    return <span className={cn("inline-flex items-center gap-1 text-xs font-medium text-[#7d8a93]", className)}>{flat ? <Minus className="h-3 w-3" /> : null}{flat ? "flat" : delta.label}</span>;
  }
  const up = delta.value > 0;
  const good = goodWhen === "up" ? up : !up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums", good ? "text-[#74d6c3]" : "text-[#e785a2]", className)}>
      <Icon className="h-3 w-3" />
      {delta.label}
    </span>
  );
}

export function KpiCard({ label, value, info, current, previous, kind, goodWhen, previousLabel, footnote, icon: Icon, accent }: {
  label: string;
  value: string;
  info: ReactNode;
  current: number;
  previous: number;
  kind?: DeltaKind;
  goodWhen?: "up" | "down";
  previousLabel: string;
  footnote?: string;
  icon: LucideIcon;
  accent: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#151c23] p-4 md:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#83919a]">
          {label}
          <InfoTip>{info}</InfoTip>
        </p>
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg" style={{ color: accent, backgroundColor: `${accent}18` }}>
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <p className="mt-2 font-display text-[28px] font-semibold leading-none tracking-[-0.04em] text-[#f2f4f3] tabular-nums">{value}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <DeltaBadge current={current} previous={previous} kind={kind} goodWhen={goodWhen} />
        <span className="text-[#66737d]">vs {previousLabel}</span>
      </div>
      {footnote && <p className="mt-1.5 text-[11px] text-[#5f6c76]">{footnote}</p>}
    </div>
  );
}

export function ShareBar({ value, color = palette.teal }: { value: number; color?: string }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, backgroundColor: color }} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] px-6 py-10 text-center">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/[0.05] text-[#8b98a1]"><Icon className="h-4 w-4" /></span>
      <p className="mt-3 text-sm font-semibold text-[#dbe3df]">{title}</p>
      {children && <div className="mt-1 max-w-sm text-xs leading-5 text-[#77858e]">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SampleBanner() {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#e6b87a]/25 bg-[#e6b87a]/[0.06] px-4 py-3 text-xs leading-5 text-[#c9b89c]">
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-[#e6b87a]" />
      <p>
        <span className="font-semibold text-[#f0d2a6]">Sample data.</span> No database is configured, so every number on this page is generated for preview purposes. Set
        <code className="mx-1 rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">DATABASE_URL</code>
        to see your real traffic.
      </p>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-xl bg-white/[0.04]", className)} />;
}

export function ErrorPanel({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-[#e785a2]/25 bg-[#e785a2]/[0.06] px-4 py-3 text-xs text-[#e8b3c3]">
      Couldn’t load this data: {message}
      {onRetry && <button onClick={onRetry} className="ml-2 font-semibold text-[#f3c6d4] underline-offset-2 hover:underline">Try again</button>}
    </div>
  );
}

export function StatusPill({ status }: { status: "active" | "new" | "returning" }) {
  const styles = {
    active: "bg-[#74d6c3]/12 text-[#74d6c3]",
    new: "bg-[#e6b87a]/12 text-[#e6b87a]",
    returning: "bg-[#8b9cf5]/12 text-[#b8c1ff]",
  }[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold capitalize", styles)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

export const thClass = "pb-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#66747d]";
export const tdNum = "py-3 text-right text-sm tabular-nums text-[#b3bec2]";
