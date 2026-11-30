#!/usr/bin/env node
/**
 * Sends simulated visits through the real ingest endpoint (tracking.ingest),
 * exactly as the browser tracker would. Useful for local development and demos.
 * Data is timestamped by the server, so it all lands at "now".
 *
 *   node scripts/simulate-traffic.mjs --site-key site_xxx [--base http://localhost:3000] [--visitors 120]
 *
 * Do not point this at a production deployment: it creates real rows.
 */
import crypto from "node:crypto";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, value, index, all) => (value.startsWith("--") ? [...pairs, [value.slice(2), all[index + 1]]] : pairs), []),
);
const base = (args.base ?? "http://localhost:3000").replace(/\/$/, "");
const siteKey = args["site-key"];
const visitorCount = Number(args.visitors ?? 120);
const origin = args.origin ?? base;
if (!siteKey) {
  console.error("Missing --site-key (register a site under Settings first).");
  process.exit(1);
}

const pick = weighted => {
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [value, weight] of weighted) if ((roll -= weight) <= 0) return value;
  return weighted[0][0];
};
const randInt = (min, max) => Math.floor(min + Math.random() * (max - min + 1));
const id = prefix => `${prefix}${crypto.randomBytes(12).toString("hex")}`;

const SOURCES = [
  [{ referrer: "https://www.google.com/", query: "" }, 34],
  [{ referrer: undefined, query: "" }, 24],
  [{ referrer: "https://www.bing.com/", query: "" }, 5],
  [{ referrer: "https://l.instagram.com/", query: "" }, 9],
  [{ referrer: "https://www.linkedin.com/", query: "" }, 5],
  [{ referrer: "https://www.zillow-forum.example/thread/42", query: "" }, 9],
  [{ referrer: "https://www.google.com/", query: "?utm_source=google&utm_medium=cpc&utm_campaign=lofts" }, 8],
  [{ referrer: undefined, query: "?utm_source=newsletter&utm_medium=email&utm_campaign=november" }, 6],
];
const DEVICES = [
  [{ deviceType: "Desktop", browser: "Chrome", os: "Windows", conv: 1.2 }, 34],
  [{ deviceType: "Desktop", browser: "Safari", os: "macOS", conv: 1.2 }, 18],
  [{ deviceType: "Mobile", browser: "Safari", os: "iOS", conv: 0.55 }, 26],
  [{ deviceType: "Mobile", browser: "Chrome", os: "Android", conv: 0.5 }, 15],
  [{ deviceType: "Tablet", browser: "Safari", os: "iOS", conv: 0.8 }, 7],
];
const LANDING = [["/", 45], ["/properties", 20], ["/properties/harbor-lofts", 12], ["/insights/2026-market-report", 15], ["/pricing", 8]];
const NEXT = {
  "/": [["/properties", 6], ["/pricing", 2], ["/about", 1], ["/insights/2026-market-report", 2]],
  "/properties": [["/properties/harbor-lofts", 6], ["/properties/cedar-row", 3], ["/pricing", 2]],
  "/properties/harbor-lofts": [["/contact", 3], ["/properties", 3], ["/pricing", 2]],
  "/properties/cedar-row": [["/contact", 2], ["/properties", 3]],
  "/pricing": [["/contact", 3], ["/properties", 2]],
  "/insights/2026-market-report": [["/properties", 3], ["/contact", 1]],
  "/about": [["/contact", 2], ["/properties", 2]],
  "/contact": [["/", 1]],
};
const TITLES = {
  "/": "Northbank Living — Home",
  "/properties": "Available properties",
  "/properties/harbor-lofts": "Harbor Lofts — 2 & 3 bed residences",
  "/properties/cedar-row": "Cedar Row townhomes",
  "/pricing": "Pricing & availability",
  "/insights/2026-market-report": "2026 market report",
  "/about": "About us",
  "/contact": "Contact us",
};
const FIRST = ["Avery", "Jordan", "Priya", "Sam", "Taylor", "Morgan", "Riley", "Casey", "Noah", "Lena", "Omar", "Mei"];
const LAST = ["Shah", "Brooks", "Lee", "Rivera", "Okafor", "Novak", "Kim", "Haddad", "Moreau", "Silva"];

let sent = 0;
let failed = 0;
async function send(body) {
  const response = await fetch(`${base}/api/trpc/tracking.ingest`, {
    method: "POST",
    headers: { "content-type": "text/plain", origin },
    body: JSON.stringify({ json: { siteKey, ...body } }),
  });
  sent += 1;
  if (!response.ok) {
    failed += 1;
    if (failed <= 3) console.error(`Ingest failed (${response.status}): ${(await response.text()).slice(0, 200)}`);
  }
}

async function simulateVisitor(index) {
  const anonymousId = id("v_");
  const device = pick(DEVICES);
  const sessionsForVisitor = Math.random() < 0.22 ? randInt(2, 3) : 1;
  for (let s = 0; s < sessionsForVisitor; s++) {
    const source = s === 0 ? pick(SOURCES) : { referrer: undefined, query: "" };
    const sessionKey = id("s_");
    const context = { anonymousId, sessionKey, deviceType: device.deviceType, browser: device.browser, os: device.os };
    const bounce = Math.random() < (source.referrer?.includes("instagram") ? 0.55 : 0.33);
    const pages = bounce ? 1 : randInt(2, 6);
    let path = pick(LANDING);
    let converted = false;
    for (let p = 0; p < pages; p++) {
      const url = `${origin}${path}${p === 0 ? source.query : ""}`;
      const hit = { ...context, url, path, title: TITLES[path] ?? path, referrer: p === 0 ? source.referrer : `${origin}/` };
      await send({ ...hit, type: "pageview", scrollDepth: 0 });
      if (!bounce) {
        const deep = Math.random() < 0.45;
        await send({ ...hit, type: "heartbeat", durationSeconds: deep ? randInt(45, 240) : randInt(6, 40), scrollDepth: deep ? randInt(70, 100) : randInt(15, 65) });
        if (path.startsWith("/properties") && Math.random() < 0.5) await send({ ...hit, type: "event", event: { name: path === "/properties" ? "property_filter_used" : "gallery_opened", category: "engagement", properties: { listing: path.split("/")[2] ?? "all" } } });
        if (path === "/pricing" && Math.random() < 0.6) await send({ ...hit, type: "event", event: { name: "pricing_toggle", category: "intent", properties: { plan: Math.random() < 0.5 ? "annual" : "monthly" } } });
        if (path.startsWith("/insights") && Math.random() < 0.18 * device.conv) {
          await send({ ...hit, type: "event", event: { name: "download_market_report", category: "conversion", properties: { format: "pdf" } } });
          converted = true;
        }
        if (path === "/properties/harbor-lofts" && Math.random() < 0.12 * device.conv) {
          await send({ ...hit, type: "event", event: { name: "schedule_tour", category: "conversion", properties: { unit: `${randInt(1, 9)}B` } } });
          converted = true;
        }
        if (path === "/contact" && Math.random() < 0.35 * device.conv) {
          await send({ ...hit, type: "event", event: { name: "contact_form_submitted", category: "conversion", properties: { topic: "viewing" } } });
          converted = true;
          if (Math.random() < 0.7) {
            const first = FIRST[index % FIRST.length];
            const last = LAST[(index * 7) % LAST.length];
            await send({ ...hit, type: "event", event: { name: "identity_known", category: "identity", properties: { email: `${first}.${last}.${index}@example.com`.toLowerCase(), name: `${first} ${last}`, company: Math.random() < 0.4 ? `${last} Capital` : undefined } } });
          }
        }
      }
      const options = NEXT[path];
      if (!options || converted) break;
      path = pick(options);
    }
  }
}

const started = Date.now();
const concurrency = 6;
let next = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < visitorCount) await simulateVisitor(next++);
}));
console.log(`Simulated ${visitorCount} visitors: ${sent} hits sent, ${failed} failed, in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
if (failed) process.exitCode = 1;
