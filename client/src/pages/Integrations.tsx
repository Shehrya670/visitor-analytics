import { EmptyState, ErrorPanel, Panel, PanelHeader, SampleBanner, Skeleton } from "@/components/analytics/primitives";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { formatNumber, formatPercent, timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AlertTriangle, Check, Clock3, Copy, KeyRound, Plus, RefreshCw, Send, ShieldCheck, Trash2, Webhook, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const EVENT_OPTIONS = [
  { value: "pageview.*", label: "Page views", hint: "pageview.recorded" },
  { value: "event.*", label: "Custom events", hint: "event.recorded" },
];

const generateSecret = () => {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `whsec_${Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")}`;
};

export default function IntegrationsPage() {
  const utils = trpc.useUtils();
  const endpointsQuery = trpc.webhooks.endpoints.useQuery();
  const deliveriesQuery = trpc.webhooks.deliveries.useQuery({ limit: 15 }, { refetchInterval: 15_000 });
  const invalidate = () => { void utils.webhooks.endpoints.invalidate(); void utils.webhooks.deliveries.invalidate(); };
  const onError = (error: { message: string }) => toast.error(error.message);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [events, setEvents] = useState<string[]>(["pageview.*", "event.*"]);
  const [copied, setCopied] = useState(false);

  const create = trpc.webhooks.create.useMutation({
    onSuccess: () => { invalidate(); setOpen(false); setName(""); setUrl(""); setSecret(""); toast.success("Destination saved. Store the signing secret in your receiver; it can’t be shown again."); },
    onError,
  });
  const toggle = trpc.webhooks.toggle.useMutation({ onSuccess: invalidate, onError });
  const remove = trpc.webhooks.delete.useMutation({ onSuccess: invalidate, onError });
  const test = trpc.webhooks.test.useMutation({
    onSuccess: result => { invalidate(); result.status === "delivered" ? toast.success(`Test delivered (HTTP ${result.responseStatus})`) : toast.error(`Test failed${result.responseStatus ? ` (HTTP ${result.responseStatus})` : ""}; it will be retried automatically.`); },
    onError,
  });
  const retry = trpc.webhooks.retryDue.useMutation({ onSuccess: result => { invalidate(); toast.message(`Retried ${result.attempted} due deliveries, ${result.delivered} succeeded.`); }, onError });

  const isSample = endpointsQuery.data?.isSample;
  const endpoints = endpointsQuery.data?.endpoints ?? [];
  const deliveries = deliveriesQuery.data?.deliveries ?? [];
  const stats = deliveriesQuery.data?.stats;
  const total24h = stats ? stats.delivered24h + stats.failed24h : 0;

  return (
    <div className="space-y-5 p-5 md:p-8">
      {isSample && <SampleBanner />}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Delivered · 24h" value={stats ? formatNumber(stats.delivered24h) : "—"} />
        <StatTile label="Success rate · 24h" value={stats && total24h ? formatPercent(stats.delivered24h / total24h) : "—"} tone={stats && total24h && stats.delivered24h / total24h < 0.95 ? "warn" : undefined} />
        <StatTile label="Awaiting retry" value={stats ? formatNumber(stats.pendingRetries) : "—"} tone={stats?.pendingRetries ? "warn" : undefined} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
        <Panel>
          <PanelHeader
            title="Destinations"
            detail="Each endpoint receives only the event types it subscribes to, signed with its own secret."
            action={<button onClick={() => { setOpen(value => !value); if (!secret) setSecret(generateSecret()); }} disabled={isSample} className="inline-flex items-center gap-2 rounded-lg bg-[#74d6c3] px-3 py-2 text-xs font-semibold text-[#10201e] transition hover:bg-[#a4ebdd] disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Add destination</button>}
          />
          {open && (
            <form onSubmit={event => { event.preventDefault(); create.mutate({ name, url, secret, eventTypes: events.join(",") }); }} className="mb-5 space-y-4 rounded-xl border border-white/[0.09] bg-[#10171d] p-4">
              <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
                <label className="space-y-1.5"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]">Name</span><Input required minLength={2} value={name} onChange={event => setName(event.target.value)} placeholder="CRM bridge" className="border-white/10 bg-[#0d1318] text-sm" /></label>
                <label className="space-y-1.5"><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]">Endpoint URL (https)</span><Input required type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://hooks.example.com/visitor-signal" className="border-white/10 bg-[#0d1318] text-sm" /></label>
              </div>
              <label className="block space-y-1.5">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]"><KeyRound className="h-3 w-3" /> Signing secret</span>
                <div className="flex gap-2">
                  <Input required minLength={16} maxLength={128} value={secret} onChange={event => setSecret(event.target.value)} className="border-white/10 bg-[#0d1318] font-mono text-xs" />
                  <Button type="button" variant="outline" onClick={() => { void navigator.clipboard?.writeText(secret); setCopied(true); setTimeout(() => setCopied(false), 1400); }} className="shrink-0 border-white/10 bg-transparent text-xs">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}</Button>
                  <Button type="button" variant="outline" onClick={() => setSecret(generateSecret())} className="shrink-0 border-white/10 bg-transparent text-xs">Regenerate</Button>
                </div>
                <span className="text-[11px] text-[#66737d]">Copy it now. It’s encrypted at rest and never shown again.</span>
              </label>
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#697680]">Events</legend>
                {EVENT_OPTIONS.map(option => {
                  const checked = events.includes(option.value);
                  return (
                    <button type="button" key={option.value} onClick={() => setEvents(current => checked ? current.filter(item => item !== option.value) : [...current, option.value])} className={cn("rounded-lg border px-3 py-2 text-left text-xs transition", checked ? "border-[#74d6c3]/40 bg-[#74d6c3]/10 text-[#cfeee7]" : "border-white/10 text-[#84919a] hover:border-white/20")}>
                      <span className="font-medium">{option.label}</span> <span className="font-mono text-[10px] opacity-70">{option.hint}</span>
                    </button>
                  );
                })}
              </fieldset>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setOpen(false)} className="text-xs text-[#8a97a0]">Cancel</Button>
                <Button type="submit" disabled={create.isPending || events.length === 0} className="bg-[#74d6c3] text-xs text-[#10201e] hover:bg-[#a4ebdd]">{create.isPending ? "Verifying…" : "Save destination"}</Button>
              </div>
            </form>
          )}
          {endpointsQuery.isLoading ? <Skeleton className="h-28" /> : endpointsQuery.error ? <ErrorPanel message={endpointsQuery.error.message} /> : endpoints.length === 0 ? (
            <EmptyState icon={Webhook} title="No destinations yet">Add a webhook URL from your CRM, automation platform or serverless function to stream behavior downstream.</EmptyState>
          ) : (
            <div className="space-y-3">
              {endpoints.map(endpoint => {
                const healthy = endpoint.failureCount === 0;
                return (
                  <div key={endpoint.id} className="rounded-xl border border-white/[0.07] bg-[#10171d] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", endpoint.enabled ? "bg-[#74d6c3]/12 text-[#74d6c3]" : "bg-white/[0.06] text-[#687680]")}><Webhook className="h-4 w-4" /></span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#e0e9e4]">{endpoint.name}</p>
                          <p className="mt-0.5 truncate font-mono text-[10px] text-[#6d7b84]">{endpoint.url}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold", !endpoint.enabled ? "bg-white/[0.06] text-[#82909a]" : healthy ? "bg-[#74d6c3]/12 text-[#74d6c3]" : "bg-[#e785a2]/12 text-[#e785a2]")}>
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />{!endpoint.enabled ? "Paused" : healthy ? "Healthy" : `${endpoint.failureCount} consecutive failures`}
                        </span>
                        {endpoint.id > 0 && (
                          <>
                            <button onClick={() => toggle.mutate({ id: endpoint.id, enabled: !endpoint.enabled })} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[10px] text-[#9aa7ad] hover:border-white/20 hover:text-white">{endpoint.enabled ? "Pause" : "Resume"}</button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild><button className="grid h-7 w-7 place-items-center rounded-lg border border-white/10 text-[#7d8991] hover:border-[#e785a2]/40 hover:text-[#e785a2]" aria-label={`Delete ${endpoint.name}`}><Trash2 className="h-3.5 w-3.5" /></button></AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader><AlertDialogTitle>Delete {endpoint.name}?</AlertDialogTitle><AlertDialogDescription>Deliveries stop immediately and its delivery log is removed. This can’t be undone.</AlertDialogDescription></AlertDialogHeader>
                                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => remove.mutate({ id: endpoint.id })}>Delete destination</AlertDialogAction></AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] pt-3 text-[10px] text-[#75838c]">
                      <span>Events <span className="font-mono text-[#b5c1bd]">{endpoint.eventTypes}</span></span>
                      <span>Last delivery <span className="text-[#b5c1bd]">{timeAgo(endpoint.lastDeliveryAt)}{endpoint.lastStatus ? ` · HTTP ${endpoint.lastStatus}` : ""}</span></span>
                      <button onClick={() => test.mutate({ id: endpoint.id })} disabled={endpoint.id === 0 || test.isPending} className="ml-auto inline-flex items-center gap-1.5 font-medium text-[#74d6c3] disabled:text-[#56636d]"><Send className="h-3 w-3" /> Send test</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Delivery log" detail="Most recent attempts · refreshes every 15s" action={<button onClick={() => retry.mutate()} disabled={retry.isPending || isSample} className="inline-flex items-center gap-1.5 text-xs font-medium text-[#74d6c3] disabled:opacity-50"><RefreshCw className={cn("h-3 w-3", retry.isPending && "animate-spin")} /> Retry due now</button>} />
          {deliveriesQuery.isLoading ? <Skeleton className="h-40" /> : deliveries.length === 0 ? <EmptyState icon={Clock3} title="No deliveries yet" /> : (
            <div className="space-y-2">
              {deliveries.map(delivery => {
                const gaveUp = delivery.status === "failed" && !delivery.nextAttemptAt;
                const Icon = delivery.status === "delivered" ? Check : gaveUp ? XCircle : AlertTriangle;
                return (
                  <div key={delivery.id} className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-[#10171d] p-3">
                    <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg", delivery.status === "delivered" ? "bg-[#74d6c3]/12 text-[#74d6c3]" : gaveUp ? "bg-[#e785a2]/15 text-[#e785a2]" : "bg-[#e6b87a]/12 text-[#e6b87a]")}><Icon className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate font-mono text-[11px] text-[#cbd7d2]">{delivery.eventType}</p>
                        <span className="shrink-0 text-[10px] text-[#66737d]">{timeAgo(delivery.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-[10px] text-[#71808a]">
                        HTTP {delivery.responseStatus ?? "—"} · {delivery.attempts} attempt{delivery.attempts === 1 ? "" : "s"}
                        {delivery.status === "failed" && (gaveUp ? " · gave up" : delivery.nextAttemptAt ? ` · next retry ${new Date(delivery.nextAttemptAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "")}
                        {delivery.status === "pending" && " · sending"}
                      </p>
                      {delivery.status !== "delivered" && delivery.responseBody && <p className="mt-1 truncate text-[10px] text-[#8d7f86]" title={delivery.responseBody}>{delivery.responseBody}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-[11px] leading-5 text-[#83909a]">
            <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8b9cf5]" /> Failed deliveries retry automatically with exponential backoff (30s, 1m, 2m, 4m, 8m) and are abandoned after 6 attempts.
          </div>
        </Panel>
      </div>

      <div className="grid gap-3 text-xs text-[#78868e] sm:grid-cols-3">
        <InfoCard icon={ShieldCheck} color="#74d6c3" title="Signed payloads">Header <code className="font-mono">x-visitor-signal-signature</code> = <code className="font-mono">sha256=HMAC(secret, timestamp + "." + body)</code>. Reject stale timestamps.</InfoCard>
        <InfoCard icon={Copy} color="#8b9cf5" title="Idempotent envelopes">Every envelope has a unique <code className="font-mono">id</code>; retries reuse it, so deduplicate on it.</InfoCard>
        <InfoCard icon={ShieldCheck} color="#e6b87a" title="Safe destinations">Only public https endpoints are accepted; private and internal addresses are blocked.</InfoCard>
      </div>
    </div>
  );
}

function StatTile({ label, value, tone }: { label: string; value: string; tone?: "warn" }) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#151c23] p-4">
      <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#83919a]">{label}</p>
      <p className={cn("mt-2 font-display text-2xl font-semibold tabular-nums", tone === "warn" ? "text-[#e6b87a]" : "text-[#f0f4f2]")}>{value}</p>
    </div>
  );
}

function InfoCard({ icon: Icon, color, title, children }: { icon: typeof Copy; color: string; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#151c23] p-4 leading-5">
      <p className="mb-2 flex items-center gap-2 font-semibold text-[#dce6e1]"><Icon className="h-3.5 w-3.5" style={{ color }} /> {title}</p>
      {children}
    </div>
  );
}
