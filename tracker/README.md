# Visitor Signal browser tracker

The SDK captures page views (including SPA navigation), engaged time and maximum scroll depth via heartbeats, device context, and explicit custom events. `data-site-key` is required and must be registered under Settings. Sessions end after 30 minutes of inactivity. It does not capture keystrokes or raw form values.

## Installation

```html
<script
  src="https://YOUR-DEPLOYMENT/tracker.min.js"
  data-site-key="site_xxxxxxxx"
  data-respect-consent="true"
  data-consent-category="analytics"
  defer
></script>
```

The default is **consent-respecting**. Until analytics consent is granted, the SDK does not create anonymous or session identifiers and does not send a network request.

## Consent managers

The SDK detects:

- OneTrust through `OptanonActiveGroups`.
- Cookiebot through `Cookiebot.consent.statistics`.
- IAB TCF through `__tcfapi("getTCData", 2, callback)`.
- A custom adapter through `window.VisitorSignalConsent.getStatus(category)`.

A custom consent UI can call:

```js
VisitorSignal.grantConsent();
VisitorSignal.denyConsent();
window.addEventListener("visitorsignal:consent", event => {
  console.log("Analytics consent:", event.detail.granted);
});
```

To intentionally bypass consent for a fully consented environment, set `data-respect-consent="false"` only when the site’s legal/privacy configuration supports that behavior.

## Custom events

```js
VisitorSignal.track("schedule_demo", { propertyType: "multifamily" }, "conversion");
VisitorSignal.identify({ email: user.email, name: user.name, company: user.company });
VisitorSignal.page();
```

Events arrive at the tracking ingestion procedure and are asynchronously dispatched to enabled CRM webhook destinations as signed `event.recorded` envelopes.
