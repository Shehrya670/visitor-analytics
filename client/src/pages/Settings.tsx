import { EmptyState, ErrorPanel, Panel, PanelHeader, SampleBanner, Skeleton } from "@/components/analytics/primitives";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { formatNumber, timeAgo } from "@/lib/format";
import { Building2, Check, Copy, Globe2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const DEFINITIONS: [string, string][] = [
  ["Session", "Continuous activity from one browser with no gap longer than 30 minutes."],
  ["Visitor", "One anonymous browser identifier (first-party local storage), created only after consent."],
  ["Channel", "Attributed at session start from UTM medium, ad click IDs, then referrer."],
  ["Bounce", "A session with ≤ 1 page view and no tracked interaction event."],
  ["Conversion rate", "Sessions with ≥ 1 event in the “conversion” category ÷ all sessions."],
  ["Session duration", "The longer of server-measured first-to-last-hit time and the engaged time reported for its pages."],
  ["Time on page", "Visible-tab time reported by tracker heartbeats; background tabs don’t count."],
  ["Comparison period", "The window of equal length immediately before the selected window."],
];

export default function SettingsPage() {
  const utils = trpc.useUtils();
  const sites = trpc.sites.list.useQuery();
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const create = trpc.sites.create.useMutation({
    onSuccess: site => { void utils.sites.list.invalidate(); setName(""); setDomain(""); toast.success(`Registered ${site?.domain}. Add the snippet from Tracking docs.`); },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.sites.delete.useMutation({ onSuccess: () => utils.sites.list.invalidate(), onError: error => toast.error(error.message) });

  const copy = (value: string) => { void navigator.clipboard?.writeText(value); setCopied(value); setTimeout(() => setCopied(null), 1400); };

  return (
    <div className="space-y-5 p-5 md:p-8">
      {sites.data?.isSample && <SampleBanner />}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.9fr)]">
        <Panel>
          <PanelHeader title="Tracked sites" detail="Only registered site keys are accepted, and only from the registered domain or its subdomains." />
          {sites.isLoading ? <Skeleton className="h-24" /> : sites.error ? <ErrorPanel message={sites.error.message} /> : sites.data?.sites.length === 0 ? (
            <EmptyState icon={Globe2} title="No sites registered">Register your domain below to get a site key.</EmptyState>
          ) : (
            <div className="space-y-3">
              {sites.data?.sites.map(site => {
                const fresh = site.lastHitAt && Date.now() - new Date(site.lastHitAt).getTime() < 24 * 3600_000;
                return (
                  <div key={site.id} className="rounded-xl border border-white/[0.07] bg-[#10171d] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#74d6c3]/12 text-[#74d6c3]"><Globe2 className="h-4 w-4" /></span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#dfe8e4]">{site.name}</p>
                          <p className="mt-0.5 truncate text-xs text-[#71808a]">{site.domain ?? "any domain"}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`flex items-center gap-1.5 text-[11px] font-medium ${fresh ? "text-[#74d6c3]" : site.lastHitAt ? "text-[#e6b87a]" : "text-[#7d8a93]"}`}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />{site.lastHitAt ? `Last hit ${timeAgo(site.lastHitAt)}` : "Waiting for first hit"}
                        </span>
                        {site.id > 0 && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <button className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-[#7d8991] hover:border-[#e785a2]/40 hover:text-[#e785a2]" aria-label={`Remove ${site.name}`}><Trash2 className="h-3.5 w-3.5" /></button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remove {site.name}?</AlertDialogTitle>
                                <AlertDialogDescription>Its site key stops working immediately and new hits from {site.domain} will be rejected. Data already collected is kept.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => remove.mutate({ id: site.id })}>Remove site</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-3 text-[11px] text-[#75838c]">
                      <button onClick={() => copy(site.siteKey)} className="inline-flex items-center gap-1.5 font-mono text-[#b5c1bd] hover:text-[#74d6c3]" title="Copy site key">
                        {copied === site.siteKey ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{site.siteKey}
                      </button>
                      <span>{formatNumber(site.sessions30d)} sessions · 30d</span>
                      <span>Added {new Date(site.createdAt).toLocaleDateString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <form onSubmit={event => { event.preventDefault(); create.mutate({ name, domain }); }} className="mt-5 grid gap-3 border-t border-white/[0.06] pt-5 md:grid-cols-[1fr_1fr_auto]">
            <label className="space-y-1.5"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]">Site name</span><Input required minLength={2} value={name} onChange={event => setName(event.target.value)} placeholder="Marketing site" className="border-white/10 bg-[#10171d] text-sm" /></label>
            <label className="space-y-1.5"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]">Domain</span><Input required value={domain} onChange={event => setDomain(event.target.value)} placeholder="example.com" className="border-white/10 bg-[#10171d] text-sm" /></label>
            <div className="flex items-end"><Button type="submit" disabled={create.isPending || sites.data?.isSample} className="h-9 w-full gap-1.5 bg-[#74d6c3] text-[#10201e] hover:bg-[#a4ebdd]"><Plus className="h-3.5 w-3.5" />{create.isPending ? "Registering…" : "Register site"}</Button></div>
          </form>
        </Panel>

        <Panel>
          <PanelHeader title="Metric definitions" detail="How every number in this workspace is calculated." />
          <dl className="space-y-3">
            {DEFINITIONS.map(([term, definition]) => (
              <div key={term} className="border-b border-white/[0.05] pb-3 last:border-0 last:pb-0">
                <dt className="text-xs font-semibold text-[#dbe3df]">{term}</dt>
                <dd className="mt-0.5 text-xs leading-5 text-[#7d8a93]">{definition}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>
      <div className="flex gap-3 rounded-2xl border border-[#8b9cf5]/20 bg-[#8b9cf5]/[0.05] p-5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#8b9cf5]/15 text-[#b8c1ff]"><Building2 className="h-4 w-4" /></span>
        <div><p className="text-sm font-semibold text-[#dfe7ff]">Scope of this workspace</p><p className="mt-1 text-xs leading-5 text-[#99a5b6]">Visitor Signal owns behavioral collection and analytics. Lead scoring, sales summaries and CRM workflows stay downstream and consume the signed webhook stream.</p></div>
      </div>
    </div>
  );
}
