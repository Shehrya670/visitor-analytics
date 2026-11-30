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

- **Overview**: six KPIs (visitors, sessions, conversion rate, bounce rate, avg. session, page views), each compared with the previous period of equal length; a trend chart with a previous-period overlay; channel performance (share, change, bounce, conversion); new vs returning; devices; top pages (views, visitors, engaged time, scroll, entrances, exit rate); top events.
- **Live activity**: real event stream with category filters, pause/resume, and stream health (active sessions, hits in the last hour, last hit).
- **Visitors**: server-side search and status filters, first-touch channel, conversions per visitor, CSV export, and a profile drawer with sessions and a merged page-view/event timeline.
- **Segments**: rule-based behavioral cohorts (converters, engaged returners, deep readers, identified, first-time, bouncers) sized against active visitors.
- **Insights**: deterministic rule checks on the 7-day comparison, optionally narrated by `gpt-5-mini` with the rule findings as grounding. Nothing is shown below 30 sessions.
- **Settings**: site registration (site keys + allowed domain) and the metric definitions used everywhere.
- **Integrations**: signed CRM webhooks with encrypted secrets, SSRF protection, exponential-backoff retries and delivery health.
- **Browser SDK** (`tracker/tracker.js`, served at `/tracker.min.js`): consent-aware, 30-minute cross-tab sessions, engaged time and max scroll via heartbeats, SPA navigation, `text/plain` beacons that need no CORS preflight.

## Security model

- Every workspace procedure (analytics, visitors, insights, webhooks, sites) requires a signed-in **admin**. The owner (`OWNER_OPEN_ID`) is promoted to admin automatically; other users must be granted the role.
- `tracking.ingest` is public by design but only accepts **registered site keys**, and browser requests must come from the site's domain or a subdomain. It is rate-limited per IP (`INGEST_RATE_LIMIT_PER_MINUTE`, default 240) and bodies are capped at 32 KB (event properties at 4 KB). Other API routes are limited by `API_RATE_LIMIT_PER_MINUTE` (default 600).
- Webhook destinations must be public `https` URLs. Hosts resolving to private, loopback or link-local addresses are rejected when the destination is saved and again on every delivery, and redirects are not followed. Signing secrets are AES-256-GCM encrypted with a key derived from `JWT_SECRET`.
- Behind a reverse proxy, set `TRUST_PROXY` (for example `1` or `true`) so rate limiting sees client IPs.

## Sample mode

With no `DATABASE_URL` and `NODE_ENV` not set to `production`, the dashboard serves deterministic **sample data**. It is labelled on every page and can be viewed without signing in, so the UI can be explored locally. With a database configured, the dashboard only ever shows real data, including honest empty states.

## Local development

```bash
pnpm install
pnpm dev
```

Run checks with:

```bash
pnpm check
pnpm test
pnpm build
```

Apply migrations with `pnpm db:push` (migration `0003` adds `sessions.channel`, `sessions.siteId` and the indexes used by the analytics queries). The MySQL session time zone must be UTC, which drizzle assumes when it reads and writes timestamps.

### Local database

Any MySQL 8 instance works. Its session time zone must be UTC (`default-time-zone='+00:00'`). Then:

1. Put `DATABASE_URL`, `JWT_SECRET` and `LOCAL_DEV_ADMIN=true` in `.env` (gitignored). `LOCAL_DEV_ADMIN` treats direct localhost requests as an admin so you can use the dashboard without the hosted OAuth provider. It is ignored unless `NODE_ENV=development`, and refused for proxied requests.
2. Run `npx drizzle-kit migrate`.
3. Register a site under **Settings** (domain `localhost` for local testing).
4. Optionally run `node scripts/simulate-traffic.mjs --site-key <key> --visitors 150`. This sends simulated visits through the real ingest endpoint. Never point it at production.

## Install the tracker

Register the site under **Settings** to get a site key, then add this before the closing `</body>` tag:

```html
<script src="https://YOUR-DEPLOYMENT/tracker.min.js" data-site-key="site_xxxxxxxx" defer></script>
```

The SDK sends hits to the origin it was loaded from (override with `data-endpoint`). It stores only an anonymous visitor id and a session id in local storage, and only after consent. It never captures keystrokes or form values. After editing `tracker/tracker.js`, rebuild the minified file:

```bash
npx esbuild tracker/tracker.js --minify --legal-comments=inline --target=es2017 --outfile=tracker/tracker.min.js
```

Custom events (use the `conversion` category for outcomes you want rates on):

```js
VisitorSignal.track("schedule_tour", { unit: "4B" }, "conversion");
VisitorSignal.identify({ email: user.email, name: user.name, company: user.company });
```

Consent: the SDK detects OneTrust, Cookiebot and IAB TCF. For a custom consent manager, define `window.VisitorSignalConsent.getStatus(category)` before the tracker loads, or call `VisitorSignal.grantConsent()` / `VisitorSignal.denyConsent()`. Set `data-respect-consent="false"` only where consent is already handled.

## Metric definitions

| Metric | Definition |
| --- | --- |
| Window | Rolling window ending now, compared with the preceding window of equal length |
| Session | Activity with no gap longer than 30 minutes (shared across tabs) |
| Channel | Attributed at session start: UTM medium, then ad click IDs, then referrer; no referrer means Direct |
| Bounce rate | Sessions with ≤ 1 page view and no tracked event ÷ sessions |
| Conversion rate | Sessions with ≥ 1 `conversion` event ÷ sessions (changes shown in percentage points) |
| Avg. session | Longer of server-measured first-to-last-hit time and summed engaged time of its pages |
| Time on page | Visible-tab time from tracker heartbeats |
| Exit rate | Sessions ending on the page ÷ views of the page |

## CRM webhook delivery

Destinations are configured from the **Integrations** view. The server emits `pageview.recorded` and `event.recorded` envelopes with a unique id, schema version, source, timestamp, and normalized behavioral data. Every request includes:

- `x-visitor-signal-event`
- `x-visitor-signal-timestamp`
- `x-visitor-signal-signature: sha256=<HMAC_SHA256(secret, timestamp + "." + rawBody)>`

Each delivery is one row that is retried in place with exponential backoff (30s, 1m, 2m, 4m, 8m) by a background loop, and abandoned after 6 attempts. Downstream systems should reject stale timestamps and deduplicate by the envelope `id`, which is reused on retries.

## AI insights

Insights compare the last 7 days with the previous 7. Deterministic rules flag traffic swings, the biggest channel mover, unusually strong converting channels, high-exit pages, device conversion gaps and bounce-rate shifts, each with minimum-volume thresholds and evidence that quotes the exact numbers. When the built-in LLM is configured, `gpt-5-mini` receives the aggregate snapshot plus those findings and must cite only numbers it was given; otherwise the rule findings are shown directly. Results are cached for 30 minutes, and refreshes are throttled to one per minute.

## API notes

FastAPI/OpenAPI was the requested preference in the initial brief, but this hosted WebDev environment provides a Node/Express/tRPC full-stack scaffold. The implementation preserves the requested REST-style contract semantics through typed tRPC HTTP procedures, validation, database persistence, and the same API surface documented in the product UI. A later service extraction can map these procedures to FastAPI routes without changing the event schema.

## Data model

All timestamps are stored as UTC database timestamps. The UI formats timestamps in the viewer’s local timezone. Event `properties` are JSON text to preserve flexible custom event payloads without adding a column per event type.
