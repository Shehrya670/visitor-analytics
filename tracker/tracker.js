/*! Visitor Signal Tracker v0.3.0 | consent-aware behavioral collection */
(function (window, document) {
  "use strict";

  var script = document.currentScript;
  var attr = function (name) { return script ? script.getAttribute(name) : null; };
  var siteKey = attr("data-site-key");
  if (!siteKey) {
    if (window.console) console.warn("[VisitorSignal] data-site-key is required; tracking disabled.");
    return;
  }
  var defaultEndpoint = (function () {
    try { return new URL("/api/trpc/tracking.ingest", script.src).toString(); } catch (_) { return "/api/trpc/tracking.ingest"; }
  })();
  var endpoint = attr("data-endpoint") || defaultEndpoint;
  var respectConsent = attr("data-respect-consent") !== "false";
  var consentCategory = attr("data-consent-category") || "analytics";
  var consentProvider = attr("data-consent-manager") || "auto";
  var spa = attr("data-spa") !== "false";

  var VISITOR_KEY = "vs_visitor_id";
  var SESSION_KEY = "vs_session";
  var SESSION_TIMEOUT_MS = 30 * 60 * 1000;
  var HEARTBEAT_MS = 30 * 1000;

  var visitorId = null;
  var trackingAllowed = !respectConsent;
  var consentResolved = !respectConsent;
  var currentPath = null;
  var visibleMs = 0;
  var visibleSince = document.visibilityState === "visible" ? Date.now() : null;
  var maxScroll = 0;
  var heartbeatTimer = null;

  function randomId(prefix) {
    if (window.crypto && typeof window.crypto.randomUUID === "function") return prefix + window.crypto.randomUUID().replace(/-/g, "");
    var bytes = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(bytes);
    return prefix + Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }

  function storageGet(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
  function storageSet(key, value) { try { localStorage.setItem(key, value); } catch (_) {} }
  function storageRemove(key) { try { localStorage.removeItem(key); } catch (_) {} }

  /** Session = activity with no gap longer than 30 minutes, shared across tabs. */
  function sessionId() {
    var now = Date.now();
    var stored = null;
    try { stored = JSON.parse(storageGet(SESSION_KEY) || "null"); } catch (_) {}
    if (!stored || !stored.id || now - stored.last > SESSION_TIMEOUT_MS) stored = { id: randomId("s_"), last: now };
    stored.last = now;
    storageSet(SESSION_KEY, JSON.stringify(stored));
    return stored.id;
  }

  function initializeIdentity() {
    if (visitorId || !trackingAllowed) return;
    visitorId = storageGet(VISITOR_KEY) || randomId("v_");
    storageSet(VISITOR_KEY, visitorId);
  }

  function hasConsentFromProvider() {
    if (!respectConsent) return true;
    var custom = window.VisitorSignalConsent;
    if (custom && typeof custom.getStatus === "function") return custom.getStatus(consentCategory) === true;
    if (window.OneTrust && typeof window.OptanonActiveGroups === "string") return window.OptanonActiveGroups.indexOf("C0002") !== -1;
    if (window.Cookiebot && window.Cookiebot.consent) return window.Cookiebot.consent.statistics === true;
    return null;
  }

  function setConsent(granted, source) {
    consentResolved = true;
    var wasAllowed = trackingAllowed;
    trackingAllowed = granted === true;
    window.dispatchEvent(new CustomEvent("visitorsignal:consent", { detail: { granted: trackingAllowed, source: source || "manual" } }));
    if (trackingAllowed && !wasAllowed) {
      initializeIdentity();
      page();
    } else if (!trackingAllowed) {
      visitorId = null;
      storageRemove(VISITOR_KEY);
      storageRemove(SESSION_KEY);
    }
  }

  function resolveConsent() {
    if (!respectConsent) return setConsent(true, "bypass");
    var status = hasConsentFromProvider();
    if (status !== null) return setConsent(status, consentProvider);
    if (typeof window.__tcfapi === "function") {
      try {
        window.__tcfapi("getTCData", 2, function (tcData, success) {
          var consents = success && tcData && tcData.purpose && tcData.purpose.consents;
          setConsent(!!(consents && (consents[1] === true || consents[7] === true)), "tcfapi");
        });
        return;
      } catch (_) {}
    }
    /* Conservative default: with consent-respect enabled, collection waits for an explicit grant. */
    consentResolved = true;
    trackingAllowed = false;
  }

  function browserContext() {
    var ua = navigator.userAgent;
    return {
      deviceType: /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Mobile" : "Desktop",
      browser: /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other",
      os: /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Other"
    };
  }

  function send(payload) {
    if (!trackingAllowed) return;
    initializeIdentity();
    var context = browserContext();
    var body = {
      siteKey: siteKey,
      anonymousId: visitorId,
      sessionKey: sessionId(),
      url: window.location.href.slice(0, 1024),
      path: window.location.pathname.slice(0, 512) || "/",
      title: (document.title || "").slice(0, 255),
      referrer: document.referrer ? document.referrer.slice(0, 1024) : undefined,
      deviceType: context.deviceType,
      browser: context.browser,
      os: context.os
    };
    for (var key in payload) if (Object.prototype.hasOwnProperty.call(payload, key)) body[key] = payload[key];
    // text/plain is a CORS-safelisted type, so neither beacon nor fetch needs a preflight.
    var request = JSON.stringify({ json: body });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(endpoint, new Blob([request], { type: "text/plain" }))) return;
    } catch (_) {}
    try {
      fetch(endpoint, { method: "POST", headers: { "content-type": "text/plain" }, body: request, keepalive: true, credentials: "omit", mode: "cors" }).catch(function () {});
    } catch (_) {}
  }

  function engagedSeconds() {
    var total = visibleMs + (visibleSince ? Date.now() - visibleSince : 0);
    return Math.min(86400, Math.round(total / 1000));
  }

  function measureScroll() {
    var doc = document.documentElement;
    var height = Math.max(document.body ? document.body.scrollHeight : 0, doc.scrollHeight, 1);
    var depth = Math.round(((window.scrollY || doc.scrollTop) + window.innerHeight) / height * 100);
    maxScroll = Math.max(maxScroll, Math.min(100, depth));
  }

  function heartbeat() {
    if (!trackingAllowed || currentPath === null) return;
    measureScroll();
    send({ type: "heartbeat", durationSeconds: engagedSeconds(), scrollDepth: maxScroll });
  }

  function page() {
    if (!trackingAllowed) return;
    if (currentPath !== null) heartbeat();
    currentPath = window.location.pathname;
    visibleMs = 0;
    visibleSince = document.visibilityState === "visible" ? Date.now() : null;
    maxScroll = 0;
    measureScroll();
    send({ type: "pageview", scrollDepth: maxScroll });
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(function () { if (document.visibilityState === "visible") heartbeat(); }, HEARTBEAT_MS);
  }

  function track(name, properties, category) {
    if (!name) return;
    send({ type: "event", event: { name: String(name).slice(0, 160), category: category || "custom", properties: properties || {} } });
  }

  var api = {
    track: track,
    identify: function (profile) {
      if (profile && profile.email) track("identity_known", { email: profile.email, name: profile.name, company: profile.company }, "identity");
    },
    page: page,
    flush: heartbeat,
    grantConsent: function () { setConsent(true, "manual"); },
    denyConsent: function () { setConsent(false, "manual"); },
    hasConsent: function () { return trackingAllowed; },
    consentResolved: function () { return consentResolved; },
    visitorId: function () { return visitorId; }
  };
  window.VisitorSignal = api;

  if (spa && window.history && history.pushState) {
    var onRoute = function () { if (window.location.pathname !== currentPath) page(); };
    ["pushState", "replaceState"].forEach(function (method) {
      var original = history[method];
      history[method] = function () {
        var result = original.apply(this, arguments);
        setTimeout(onRoute, 0);
        return result;
      };
    });
    window.addEventListener("popstate", onRoute);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      if (visibleSince) { visibleMs += Date.now() - visibleSince; visibleSince = null; }
      heartbeat();
    } else {
      visibleSince = Date.now();
    }
  });
  window.addEventListener("pagehide", heartbeat);
  window.addEventListener("scroll", measureScroll, { passive: true });

  resolveConsent();
})(window, document);
