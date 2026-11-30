import { Panel, PanelHeader, thClass } from "@/components/analytics/primitives";
import { trpc } from "@/lib/trpc";
import { Check, Copy, Globe2, MousePointer2, ShieldCheck, Timer } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";

function CodeBlock({ code, label }: { code: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#0d1318]">
      {label && <p className="border-b border-white/[0.06] px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#66747d]">{label}</p>}
      <button
        onClick={() => { void navigator.clipboard?.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1400); }}
        className="absolute right-3 top-2 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0d1318] px-2.5 py-1 text-[10px] font-semibold text-[#a7b3b7] transition hover:border-[#74d6c3]/40 hover:text-[#74d6c3]"
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{copied ? "Copied" : "Copy"}
      </button>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-6 text-[#b6c9c3]">{code}</pre>
    </div>
  );
}

export default function DocsPage() {
  const sites = trpc.sites.list.useQuery();
  const [, setLocation] = useLocation();
  const site = sites.data?.sites[0];
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const siteKey = site?.siteKey ?? "YOUR_SITE_KEY";
  const snippet = `<script\n  src="${origin}/tracker.min.js"\n  data-site-key="${siteKey}"\n  defer\n></script>`;

  return (
    <div className="space-y-5 p-5 md:p-8">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_360px]">
        <Panel>
          <PanelHeader title="1 · Install the tracker" detail="Paste before the closing </body> tag on every page." />
          {!site && sites.data && (
            <div className="mb-4 rounded-xl border border-[#e6b87a]/25 bg-[#e6b87a]/[0.06] px-4 py-3 text-xs text-[#d8c39f]">
              No site registered yet. <button onClick={() => setLocation("/settings")} className="font-semibold text-[#f0d2a6] underline-offset-2 hover:underline">Register your domain</button> to get a site key; requests with unknown keys are rejected.
            </div>
          )}
          <CodeBlock code={snippet} label={site ? `Snippet for ${site.name}` : "Snippet"} />
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Feature icon={Globe2} color="#74d6c3" title="Page views" text="URL, title, referrer and channel; single-page apps tracked automatically." />
            <Feature icon={Timer} color="#e6b87a" title="Engagement" text="Visible-tab time and max scroll depth per page via heartbeats." />
            <Feature icon={MousePointer2} color="#8b9cf5" title="Sessions" text="30-minute inactivity timeout, shared across tabs." />
          </div>
        </Panel>
        <aside className="space-y-5">
          <Panel>
            <PanelHeader title="2 · Track conversions" detail="Use the “conversion” category for outcomes you want rates on." />
            <div className="space-y-2">
              <code className="block rounded-lg bg-[#0d1318] px-3 py-2 text-[11px] text-[#74d6c3]">VisitorSignal.track("schedule_tour", {"{ unit: \"4B\" }"}, "conversion")</code>
              <code className="block rounded-lg bg-[#0d1318] px-3 py-2 text-[11px] text-[#74d6c3]">VisitorSignal.track("gallery_opened", {"{}"}, "engagement")</code>
              <code className="block rounded-lg bg-[#0d1318] px-3 py-2 text-[11px] text-[#74d6c3]">VisitorSignal.identify({"{ email, name, company }"})</code>
            </div>
          </Panel>
          <Panel className="border-[#74d6c3]/20 bg-[#74d6c3]/[0.04]">
            <div className="mb-2 flex items-center gap-2 text-[#74d6c3]"><ShieldCheck className="h-4 w-4" /><span className="text-xs font-semibold uppercase tracking-[0.14em]">Privacy by design</span></div>
            <p className="text-xs leading-5 text-[#93a5a0]">Nothing is collected until consent is granted (OneTrust, Cookiebot, IAB TCF or a custom adapter). No keystrokes, no form values, no cross-site identity. Add <code className="font-mono">data-respect-consent="false"</code> only where consent is already handled.</p>
          </Panel>
        </aside>
      </div>
      <Panel>
        <PanelHeader title="Script attributes" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-xs">
            <thead><tr className="border-b border-white/[0.06]"><th className={thClass}>Attribute</th><th className={thClass}>Default</th><th className={thClass}>Purpose</th></tr></thead>
            <tbody className="text-[#9aa6ae]">
              {[
                ["data-site-key", "required", "Identifies the registered site. Requests from other domains are rejected."],
                ["data-endpoint", "this server", "Override the ingest URL, e.g. when proxying through your own domain."],
                ["data-respect-consent", "true", "Wait for analytics consent before creating IDs or sending data."],
                ["data-consent-category", "analytics", "Category passed to a custom VisitorSignalConsent adapter."],
                ["data-spa", "true", "Record a page view on history.pushState / popstate navigation."],
              ].map(([attribute, value, purpose]) => (
                <tr key={attribute} className="border-b border-white/[0.05] last:border-0"><td className="py-3 font-mono text-[#b7c6c0]">{attribute}</td><td className="py-3 font-mono">{value}</td><td className="py-3">{purpose}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function Feature({ icon: Icon, color, title, text }: { icon: typeof Globe2; color: string; title: string; text: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-[#10161b] p-4">
      <Icon className="mb-3 h-4 w-4" style={{ color }} />
      <p className="text-xs font-semibold text-[#dce5e1]">{title}</p>
      <p className="mt-1 text-[11px] leading-5 text-[#71808a]">{text}</p>
    </div>
  );
}
