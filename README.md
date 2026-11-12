# Visitor Signal

Visitor Signal is Project 2 in the AI-Powered Real Estate Lead Finder & CRM system: a real-time website visitor tracking and behavior analytics platform. It collects clean behavioral data—visitors, sessions, page views, interactions, and engagement—and makes that data available to downstream CRM and AI systems.

## Product boundary

This project owns behavioral data collection, validation, storage, aggregation, visitor profiles, and activity timelines. It intentionally does **not** own lead scoring, hot/warm/cold classification, AI-generated sales summaries, personalized outreach, or full CRM workflows. Those capabilities belong to Projects 1 and 3.

## Stack

- React 19, TypeScript, Vite, Tailwind CSS 4
- Express + tRPC 11 for typed REST-style API contracts
- Drizzle ORM with MySQL/TiDB
- Manus OAuth session authentication
- Recharts and Lucide React
- Lightweight, privacy-first browser tracking SDK

## Included

- Responsive dark-mode analytics dashboard with KPI cards, traffic trend, acquisition mix, top pages, live activity, and stream health.
- Visitor profiles with search, status filters, session history, device/source context, and behavior timeline.
- Behavior segments that preserve the boundary between observed behavior and downstream scoring.
- Tracking installation and API documentation view.
- Browser SDK at `tracker/tracker.js` with page-view, heartbeat, custom event, and identify hooks.
- Signed CRM webhook delivery with configurable destinations, delivery logs, retryable failures, and idempotent event envelopes.
- AI signal briefs generated server-side with `gpt-5-mini`, cached for 30 minutes, and persisted for operator review.
- Consent-aware tracking that supports OneTrust, Cookiebot, IAB TCF `__tcfapi`, and a simple `VisitorSignalConsent` adapter.
- Database schema and migration for `tracking_sites`, `visitors`, `sessions`, `page_views`, and `events`.
- Public, validated tracking ingestion procedure at `/api/trpc/tracking.ingest` and analytics procedures for overview, visitor search, and profile detail.
- Demo fallback data so the product remains useful before the first site sends production events.

## Local development

```bash
pnpm install
pnpm dev
```

The project uses the WebDev-managed `DATABASE_URL` and OAuth environment variables. Do not commit `.env` files or hard-code secrets.

Run checks with:

```bash
pnpm check
pnpm test
pnpm build
```

## Install the tracker

Add the following before the closing `</body>` tag of a site you want to measure:

```html
<script
  src="https://cdn.visitorsignal.app/tracker.min.js"
  data-site-key="site_demo_8f3c2a"
  defer
></script>
```

For local development, use the project-hosted file and set `data-endpoint` to the preview origin’s `/api/trpc/tracking.ingest` path. The SDK stores only an anonymous visitor id in local storage and a session id in session storage. It does not capture keystrokes or raw form values.

Custom events:

```js
VisitorSignal.track("schedule_demo", { propertyType: "multifamily" }, "conversion");
VisitorSignal.identify({ email: user.email, name: user.name, company: user.company });
VisitorSignal.page();
```

Consent behavior:

```html
<script
  src="/tracker/tracker.min.js"
  data-site-key="site_demo_8f3c2a"
  data-respect-consent="true"
  data-consent-category="analytics"
  defer
></script>
```

The SDK does not create an anonymous identity, local-storage id, session id, or network request until analytics consent is granted. It detects OneTrust, Cookiebot, and IAB TCF when present. For a custom consent manager, define `window.VisitorSignalConsent.getStatus(category)` before the tracker loads, or call `VisitorSignal.grantConsent()` / `VisitorSignal.denyConsent()` from the consent UI.

## CRM webhook delivery

Destinations are configured from the **Integrations** view. The server emits `pageview.recorded` and `event.recorded` envelopes with a unique id, schema version, source, timestamp, and normalized behavioral data. Every request includes:

- `x-visitor-signal-event`
- `x-visitor-signal-timestamp`
- `x-visitor-signal-signature: sha256=<HMAC_SHA256(secret, timestamp + "." + rawBody)>`

Delivery attempts are stored, surfaced in the dashboard, and retried after transient failures. Downstream systems should deduplicate by the envelope `id`.

## AI insights

The dashboard’s AI signal brief uses the server-side built-in `gpt-5-mini` model. It analyzes aggregate traffic, acquisition, page, and event data—not raw personal content—and returns strict structured JSON containing severity, summary, evidence, and a recommended operator action. Results are cached for 30 minutes and labeled as directional observations rather than lead scores.

## API notes

FastAPI/OpenAPI was the requested preference in the initial brief, but this hosted WebDev environment provides a Node/Express/tRPC full-stack scaffold. The implementation preserves the requested REST-style contract semantics through typed tRPC HTTP procedures, validation, database persistence, and the same API surface documented in the product UI. A later service extraction can map these procedures to FastAPI routes without changing the event schema.

## Data model

All timestamps are stored as UTC database timestamps. The UI formats timestamps in the viewer’s local timezone. Event `properties` are JSON text to preserve flexible custom event payloads without adding a column per event type.
