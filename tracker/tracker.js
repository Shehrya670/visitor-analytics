/*! Visitor Signal Tracker v0.2.0 | consent-aware behavioral collection */
(function (window, document) {
  "use strict";

  var script = document.currentScript;
  var siteKey = (script && script.getAttribute("data-site-key")) || "site_demo_8f3c2a";
  var endpoint = (script && script.getAttribute("data-endpoint")) || "/api/trpc/tracking.ingest";
  var respectConsent = !script || script.getAttribute("data-respect-consent") !== "false";
  var consentCategory = (script && script.getAttribute("data-consent-category")) || "analytics";
  var consentProvider = (script && script.getAttribute("data-consent-manager")) || "auto";
  var visitorKey = "vs_visitor_id";
  var sessionKey = "vs_session_id";
  var startedAt = Date.now();
  var visitorId = null;
  var currentSession = null;
  var trackingAllowed = !respectConsent;
  var consentResolved = !respectConsent;
  var identityStarted = false;
  var scrollTimer;

  function hasConsentFromProvider() {
    if (!respectConsent) return true;
    if (typeof window.VisitorSignalConsent === "object" && typeof window.VisitorSignalConsent.getStatus === "function") return window.VisitorSignalConsent.getStatus(consentCategory) === true;
    if (window.OneTrust && typeof window.OptanonActiveGroups === "string") return window.OptanonActiveGroups.indexOf("C0002") !== -1;
    if (window.Cookiebot && window.Cookiebot.consent) return window.Cookiebot.consent.statistics === true;
    if (window.__tcfapi && typeof window.__tcfapi === "function") return null;
    return null;
  }

  function initializeIdentity() {
    if (identityStarted || !trackingAllowed) return;
    identityStarted = true;
    visitorId = localStorage.getItem(visitorKey) || "v_" + Math.random().toString(36).slice(2, 10);
    currentSession = sessionStorage.getItem(sessionKey) || "sess_" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(visitorKey, visitorId);
    sessionStorage.setItem(sessionKey, currentSession);
  }

  function setConsent(granted, source) {
    consentResolved = true;
    trackingAllowed = granted === true;
    if (trackingAllowed) {
      initializeIdentity();
      window.dispatchEvent(new CustomEvent("visitorsignal:consent", { detail: { granted: true, source: source || "manual" } }));
      page();
    } else {
      visitorId = null;
      currentSession = null;
      identityStarted = false;
      try { localStorage.removeItem(visitorKey); sessionStorage.removeItem(sessionKey); } catch (_) {}
      window.dispatchEvent(new CustomEvent("visitorsignal:consent", { detail: { granted: false, source: source || "manual" } }));
    }
  }

  function resolveConsent() {
    if (!respectConsent) return setConsent(true, "bypass");
    var status = hasConsentFromProvider();
    if (status !== null) return setConsent(status, consentProvider);
    if (window.__tcfapi && typeof window.__tcfapi === "function") {
      try {
        window.__tcfapi("getTCData", 2, function (tcData, success) {
          var granted = success && tcData && tcData.purpose && tcData.purpose.consents && (tcData.purpose.consents[1] === true || tcData.purpose.consents[7] === true);
          setConsent(granted, "tcfapi");
        });
        return;
      } catch (_) {}
    }
    /* Conservative default: a site with consent-respect enabled must explicitly grant. */
    consentResolved = true;
    trackingAllowed = false;
  }

  function browserContext() {
    var ua = navigator.userAgent;
    return { deviceType: /Mobi|Android/i.test(ua) ? "Mobile" : /Tablet|iPad/i.test(ua) ? "Tablet" : "Desktop", browser: /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other", os: /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : "Other" };
  }

  function send(payload) {
    if (!trackingAllowed) return;
    initializeIdentity();
    var body = Object.assign({ siteKey: siteKey, anonymousId: visitorId, sessionKey: currentSession, url: window.location.href, path: window.location.pathname, title: document.title, referrer: document.referrer || undefined }, browserContext(), payload || {});
    try {
      var request = JSON.stringify({ json: body });
      if (navigator.sendBeacon && body.type !== "pageview") navigator.sendBeacon(endpoint, new Blob([request], { type: "application/json" }));
      else fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: request, keepalive: true }).catch(function () {});
    } catch (_) {}
  }

  function page() { if (!trackingAllowed) return; startedAt = Date.now(); send({ type: "pageview", scrollDepth: 0 }); }
  function event(name, properties, category) { send({ type: "event", event: { name: name, category: category || "custom", properties: properties || {} } }); }
  function heartbeat() { send({ type: "heartbeat", durationSeconds: Math.round((Date.now() - startedAt) / 1000), scrollDepth: Math.round((window.scrollY + window.innerHeight) / Math.max(document.body.scrollHeight, 1) * 100) }); }

  var api = {
    track: event,
    identify: function (profile) { if (profile && profile.email) event("identity_known", { email: profile.email, name: profile.name, company: profile.company }, "identity"); },
    page: page,
    flush: heartbeat,
    grantConsent: function () { setConsent(true, "manual"); },
    denyConsent: function () { setConsent(false, "manual"); },
    hasConsent: function () { return trackingAllowed; },
    consentResolved: function () { return consentResolved; },
    visitorId: function () { return visitorId; },
    sessionId: function () { return currentSession; }
  };

  window.VisitorSignal = api;
  resolveConsent();
  window.addEventListener("beforeunload", heartbeat);
  window.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") heartbeat(); });
  window.addEventListener("scroll", function () { window.clearTimeout(scrollTimer); scrollTimer = window.setTimeout(heartbeat, 1800); }, { passive: true });
})(window, document);
