import { EmptyState, ErrorPanel, Panel, PanelHeader, SampleBanner, Skeleton, StatusPill, palette, tdNum, thClass } from "@/components/analytics/primitives";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { downloadCsv, formatDateTime, formatDuration, formatNumber, initials, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ArrowRight, Download, Search, UserRound, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { ActivityRow } from "./Activity";

type Status = "all" | "active" | "returning" | "new";

const STATUS_HELP: Record<Status, string> = {
  all: "Most recently seen first",
  active: "Seen in the last 30 minutes",
  new: "One session so far, not active now",
  returning: "Two or more sessions, not active now",
};

function useDebounced<T>(value: T, ms = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

export default function VisitorsPage({ onSelectVisitor }: { onSelectVisitor: (id: number) => void }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>("all");
  const debouncedSearch = useDebounced(search);
  const query = trpc.analytics.visitors.useQuery({ search: debouncedSearch, status }, { placeholderData: previous => previous });
  const rows = query.data?.rows ?? [];

  const exportCsv = () =>
    downloadCsv(`visitors-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["id", "visitor", "email", "company", "anonymous_id", "status", "first_seen", "last_seen", "sessions", "page_views", "events", "conversions", "first_channel", "device", "location"],
      ...rows.map(row => [row.id, row.label, row.email, row.company, row.anonymousId, row.status, row.firstSeenAt, row.lastSeenAt, row.totalSessions, row.totalPageViews, row.totalEvents, row.conversions, row.firstChannel, row.device, row.location]),
    ]);

  return (
    <div className="space-y-5 p-5 md:p-8">
      {query.data?.isSample && <SampleBanner />}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#677681]" />
          <Input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email, company or visitor ID" className="h-10 border-white/[0.09] bg-[#151c23] pl-10 text-sm text-[#e7efeb] placeholder:text-[#63717b] focus-visible:ring-[#74d6c3]/50" aria-label="Search visitors" />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(["all", "active", "new", "returning"] as const).map(item => (
            <button key={item} onClick={() => setStatus(item)} title={STATUS_HELP[item]} className={cn("rounded-lg border px-3 py-2 text-xs font-medium capitalize transition", status === item ? "border-[#74d6c3]/35 bg-[#74d6c3]/10 text-[#74d6c3]" : "border-white/[0.08] text-[#82909a] hover:border-white/20 hover:text-white")}>{item}</button>
          ))}
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Visitor profiles"
          detail={query.data ? `${formatNumber(query.data.total)} matching · ${STATUS_HELP[status].toLowerCase()}${query.data.total > rows.length ? ` · showing ${rows.length}` : ""}` : "Loading…"}
          info="A visitor is one browser identifier. Profiles become identified when your site calls VisitorSignal.identify()."
          action={<button onClick={exportCsv} disabled={!rows.length} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-[#aeb9bd] transition hover:border-white/20 hover:text-white disabled:opacity-40"><Download className="h-3.5 w-3.5" /> Export CSV</button>}
        />
        {query.isLoading ? (
          <div className="space-y-3">{[1, 2, 3, 4, 5].map(item => <Skeleton key={item} className="h-14" />)}</div>
        ) : query.error && !query.data ? (
          <ErrorPanel message={query.error.message} onRetry={() => query.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title={search || status !== "all" ? "No visitors match these filters" : "No visitors yet"}>{search || status !== "all" ? "Try a broader search or another status." : "Visitors appear after the tracker records their first page view."}</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left">
              <thead>
                <tr className="border-b border-white/[0.06]">
                  <th className={thClass}>Visitor</th>
                  <th className={thClass}>Last seen</th>
                  <th className={cn(thClass, "text-right")}>Sessions</th>
                  <th className={cn(thClass, "text-right")}>Page views</th>
                  <th className={cn(thClass, "text-right")}>Conversions</th>
                  <th className={cn(thClass, "pl-6")}>First channel</th>
                  <th className={thClass}>Device</th>
                  <th className={cn(thClass, "text-right")}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.id} onClick={() => onSelectVisitor(row.id)} onKeyDown={event => event.key === "Enter" && onSelectVisitor(row.id)} tabIndex={0} className="cursor-pointer border-b border-white/[0.05] transition last:border-0 hover:bg-white/[0.025] focus:bg-white/[0.04] focus:outline-none">
                    <td className="py-3.5">
                      <div className="flex items-center gap-3">
                        <div className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-full text-[10px] font-semibold", row.identified ? "bg-[#8b9cf5]/15 text-[#b8c1ff]" : "bg-white/[0.06] text-[#7d8a93]")}>{row.identified ? initials(row.label) : <UserRound className="h-3.5 w-3.5" />}</div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#dce4e0]">{row.label}</p>
                          <p className="mt-0.5 truncate text-xs text-[#6e7c85]">{row.company || row.email || row.location}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 text-sm text-[#a9b4b7]" title={new Date(row.lastSeenAt).toLocaleString()}>{timeAgo(row.lastSeenAt)}</td>
                    <td className={tdNum}>{formatNumber(row.totalSessions)}</td>
                    <td className={tdNum}>{formatNumber(row.totalPageViews)}</td>
                    <td className={cn(tdNum, row.conversions > 0 && "font-semibold text-[#eea3b8]")}>{formatNumber(row.conversions)}</td>
                    <td className="py-3.5 pl-6 text-sm text-[#a9b4b7]">{row.firstChannel}</td>
                    <td className="py-3.5 text-sm text-[#a9b4b7]">{row.device}</td>
                    <td className="py-3.5 text-right"><StatusPill status={row.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function VisitorDrawer({ id, onClose, onSelectVisitor }: { id: number | null; onClose: () => void; onSelectVisitor: (id: number) => void }) {
  const query = trpc.analytics.visitor.useQuery({ id: id ?? 1 }, { enabled: id !== null, retry: false });
  const data = id !== null ? query.data : undefined;
  const visitor = data?.visitor;

  return (
    <Sheet open={id !== null} onOpenChange={open => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto border-white/[0.09] bg-[#11181e] text-[#e8efeb] sm:max-w-xl">
        <SheetHeader className="border-b border-white/[0.07] pb-5">
          <SheetTitle className="text-left font-display text-xl text-[#eef4f0]">Visitor profile</SheetTitle>
          <SheetDescription className="text-left text-xs text-[#76838c]">Sessions and behavior timeline for one browser identity.</SheetDescription>
        </SheetHeader>
        {query.isLoading ? (
          <div className="space-y-3 p-4"><Skeleton className="h-24" /><Skeleton className="h-40" /><Skeleton className="h-60" /></div>
        ) : query.error ? (
          <div className="p-4"><ErrorPanel message={query.error.message} /></div>
        ) : visitor ? (
          <div className="space-y-7 p-4">
            {data.isSample && <SampleBanner />}
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-[#74d6c3]/15 font-semibold text-[#74d6c3]">{visitor.identified ? initials(visitor.label) : <UserRound className="h-5 w-5" />}</div>
              <div className="min-w-0">
                <h3 className="truncate font-display text-lg font-semibold">{visitor.label}</h3>
                <p className="truncate text-xs text-[#7d8b94]">{[visitor.email, visitor.company].filter(Boolean).join(" · ") || visitor.anonymousId}</p>
              </div>
              <span className="ml-auto"><StatusPill status={visitor.status} /></span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["Sessions", visitor.totalSessions], ["Page views", visitor.totalPageViews], ["Events", visitor.totalEvents], ["Conversions", visitor.conversions]] as const).map(([label, value]) => (
                <div key={label} className="rounded-xl border border-white/[0.07] bg-[#151e25] p-3">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-[#687681]">{label}</p>
                  <p className="mt-1.5 font-display text-xl font-semibold tabular-nums">{formatNumber(value)}</p>
                </div>
              ))}
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-white/[0.07] bg-[#151e25] p-4 text-xs">
              <div><dt className="text-[#687681]">First seen</dt><dd className="mt-0.5 text-[#d3dcd8]">{formatDateTime(visitor.firstSeenAt)}</dd></div>
              <div><dt className="text-[#687681]">Last seen</dt><dd className="mt-0.5 text-[#d3dcd8]">{formatDateTime(visitor.lastSeenAt)}</dd></div>
              <div><dt className="text-[#687681]">Acquired via</dt><dd className="mt-0.5 text-[#d3dcd8]">{visitor.firstChannel}</dd></div>
              <div><dt className="text-[#687681]">Latest device</dt><dd className="mt-0.5 text-[#d3dcd8]">{visitor.device}</dd></div>
              <div className="col-span-2"><dt className="text-[#687681]">Visitor ID</dt><dd className="mt-0.5 font-mono text-[11px] text-[#9aa6ae]">{visitor.anonymousId}</dd></div>
            </dl>

            <div>
              <PanelHeader title="Sessions" detail={`${data.sessions.length} most recent`} />
              <div className="space-y-2">
                {data.sessions.map(session => (
                  <div key={session.id} className="rounded-xl border border-white/[0.07] bg-[#151e25] p-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-[#dce6e1]">
                        <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", session.isActive ? "bg-[#74d6c3]" : "bg-[#55626b]")} />
                        <span className="truncate">{session.entryPage ?? "—"}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[#56636c]" />
                        <span className="truncate">{session.exitPage ?? "—"}</span>
                      </span>
                      <span className="shrink-0 text-[10px] tabular-nums text-[#76848c]">{formatDateTime(session.startedAt)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-[#75838d]">
                      <span>{formatDuration(session.durationSeconds)}</span>
                      <span>{session.pageViews} page views</span>
                      <span>{session.events} events</span>
                      <span style={{ color: palette.indigo }}>{session.channel}</span>
                      <span>{session.device}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <PanelHeader title="Behavior timeline" detail="Page views and events, newest first" />
              {data.timeline.length === 0 ? <p className="text-xs text-[#77858e]">No activity recorded.</p> : (
                <div className="divide-y divide-white/[0.06]">{data.timeline.map(item => <ActivityRow key={item.id} item={item} showVisitor={false} onSelectVisitor={onSelectVisitor} />)}</div>
              )}
            </div>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
