import DashboardLayout from "@/components/DashboardLayout";
import { Skeleton } from "@/components/analytics/primitives";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { RANGE_LABELS, type Range } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useIsFetching } from "@tanstack/react-query";
import { LockKeyhole, LogIn, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import ActivityPage from "./Activity";
import DocsPage from "./Docs";
import IntegrationsPage from "./Integrations";
import OverviewPage from "./Overview";
import SegmentsPage from "./Segments";
import SettingsPage from "./Settings";
import VisitorsPage, { VisitorDrawer } from "./Visitors";

const PAGES: Record<string, { eyebrow: string; title: string; description: string; usesRange?: boolean }> = {
  "/": { eyebrow: "Overview", title: "Traffic & conversion", description: "How many people arrived, where from, and what they did.", usesRange: true },
  "/activity": { eyebrow: "Live activity", title: "Event stream", description: "Page views and events as they arrive." },
  "/visitors": { eyebrow: "Visitors", title: "Visitor profiles", description: "Search and inspect individual journeys." },
  "/segments": { eyebrow: "Segments", title: "Behavioral segments", description: "Rule-based audiences sized against active visitors.", usesRange: true },
  "/docs": { eyebrow: "Implementation", title: "Tracking setup", description: "Install the SDK and instrument conversions." },
  "/settings": { eyebrow: "Settings", title: "Sites & definitions", description: "Registered sites and how each metric is calculated." },
  "/integrations": { eyebrow: "Integrations", title: "CRM webhooks", description: "Deliver signed behavioral events downstream." },
};

const RANGE_KEY = "vs-range";

function useRange() {
  const [range, setRange] = useState<Range>(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(RANGE_KEY) : null;
    return saved === "24h" || saved === "7d" || saved === "30d" ? saved : "7d";
  });
  useEffect(() => localStorage.setItem(RANGE_KEY, range), [range]);
  return [range, setRange] as const;
}

function TopBar({ path, range, onRange }: { path: string; range: Range; onRange: (range: Range) => void }) {
  const meta = PAGES[path] ?? PAGES["/"];
  const utils = trpc.useUtils();
  const fetching = useIsFetching() > 0;
  return (
    <header className="sticky top-0 z-30 flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#10151b]/90 px-5 py-3 backdrop-blur-xl md:px-8">
      <div className="min-w-0">
        <p className="mb-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#74d6c3]">{meta.eyebrow}</p>
        <h1 className="truncate font-display text-xl font-semibold tracking-[-0.03em] text-[#f2f4f3]">{meta.title}</h1>
        <p className="hidden text-xs text-[#87949e] sm:block">{meta.description}</p>
      </div>
      <div className="flex items-center gap-2">
        {meta.usesRange && (
          <div role="radiogroup" aria-label="Date range" className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#151c23] p-1">
            {(Object.keys(RANGE_LABELS) as Range[]).map(item => (
              <button key={item} role="radio" aria-checked={range === item} onClick={() => onRange(item)} title={RANGE_LABELS[item].long} className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition", range === item ? "bg-[#74d6c3] text-[#0e1919]" : "text-[#82909a] hover:text-[#dae3df]")}>
                {RANGE_LABELS[item].long}
              </button>
            ))}
          </div>
        )}
        <button onClick={() => void utils.invalidate()} className="grid h-9 w-9 place-items-center rounded-lg border border-white/10 text-[#aab5bc] transition hover:border-[#74d6c3]/50 hover:text-[#74d6c3]" aria-label="Refresh data" title="Refresh data">
          <RefreshCw className={cn("h-3.5 w-3.5", fetching && "animate-spin")} />
        </button>
      </div>
    </header>
  );
}

function AccessGate({ signedIn }: { signedIn: boolean }) {
  const { logout } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center bg-[#10151b] p-6">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#151c23] p-8 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[#74d6c3]/12 text-[#74d6c3]"><LockKeyhole className="h-5 w-5" /></span>
        <h1 className="mt-5 font-display text-xl font-semibold text-[#f0f4f2]">{signedIn ? "Admin access required" : "Sign in to Visitor Signal"}</h1>
        <p className="mt-2 text-sm leading-6 text-[#84919a]">
          {signedIn ? "This workspace contains visitor data, so only workspace admins can view it. Ask the workspace owner to grant you the admin role." : "Visitor analytics are private. Sign in with an admin account to continue."}
        </p>
        <button onClick={() => (signedIn ? void logout() : startLogin())} className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#74d6c3] px-4 py-2.5 text-sm font-semibold text-[#10201e] transition hover:bg-[#a4ebdd]">
          <LogIn className="h-4 w-4" /> {signedIn ? "Sign in with another account" : "Sign in"}
        </button>
      </div>
    </div>
  );
}

export default function Home() {
  const [location] = useLocation();
  const [range, setRange] = useRange();
  const [selectedVisitor, setSelectedVisitor] = useState<number | null>(null);
  const access = trpc.auth.access.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });

  if (access.isLoading) return <div className="min-h-screen bg-[#10151b] p-8"><Skeleton className="h-full min-h-[60vh]" /></div>;
  if (!access.data?.canView) return <AccessGate signedIn={Boolean(access.data?.signedIn)} />;

  const path = PAGES[location] ? location : "/";
  const page = {
    "/": <OverviewPage range={range} />,
    "/activity": <ActivityPage onSelectVisitor={setSelectedVisitor} />,
    "/visitors": <VisitorsPage onSelectVisitor={setSelectedVisitor} />,
    "/segments": <SegmentsPage range={range} />,
    "/docs": <DocsPage />,
    "/settings": <SettingsPage />,
    "/integrations": <IntegrationsPage />,
  }[path];

  return (
    <DashboardLayout sampleMode={access.data.sampleMode}>
      <TopBar path={path} range={range} onRange={setRange} />
      {page}
      <VisitorDrawer id={selectedVisitor} onClose={() => setSelectedVisitor(null)} onSelectVisitor={setSelectedVisitor} />
    </DashboardLayout>
  );
}
