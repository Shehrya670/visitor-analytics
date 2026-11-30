/**
 * Marketing-channel attribution for a session, computed once at ingest time
 * from the landing URL (UTM parameters / click ids) and the document referrer.
 * Rules follow the common GA-style default channel grouping, simplified.
 */
export const CHANNELS = [
  "Direct",
  "Organic search",
  "Paid search",
  "Social",
  "Email",
  "Referral",
  "Display",
] as const;

export type Channel = (typeof CHANNELS)[number];

const SEARCH_HOSTS = ["google.", "bing.com", "duckduckgo.com", "yahoo.", "baidu.com", "yandex.", "ecosia.org", "search.brave.com", "startpage.com"];
const SOCIAL_HOSTS = ["facebook.com", "fb.com", "instagram.com", "linkedin.com", "lnkd.in", "t.co", "twitter.com", "x.com", "reddit.com", "youtube.com", "tiktok.com", "pinterest.", "threads.net", "whatsapp.com"];
const EMAIL_HOSTS = ["mail.google.com", "outlook.live.com", "outlook.office.com", "mail.yahoo.com"];

function safeUrl(value?: string | null) {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

/** "google." matches google.com / google.co.uk / news.google.com, but not notgoogle.example. */
const hostMatches = (host: string, list: string[]) =>
  list.some(entry => (entry.endsWith(".") ? host.startsWith(entry) || host.includes(`.${entry}`) : host === entry || host.endsWith(`.${entry}`)));

export function classifyChannel(landingUrl: string, referrer?: string | null): Channel {
  const landing = safeUrl(landingUrl);
  const params = landing?.searchParams;
  const medium = params?.get("utm_medium")?.toLowerCase() ?? "";

  if (medium) {
    if (/^(cpc|ppc|paid|paidsearch|paid_search|sem)$/.test(medium)) return "Paid search";
    if (/^(email|e-mail|newsletter)$/.test(medium)) return "Email";
    if (/social/.test(medium)) return "Social";
    if (/^(display|banner|cpm|programmatic)$/.test(medium)) return "Display";
    if (medium === "organic") return "Organic search";
    if (medium === "referral") return "Referral";
  }
  if (params?.has("gclid") || params?.has("msclkid") || params?.has("gbraid") || params?.has("wbraid")) return "Paid search";
  if (params?.has("fbclid") || params?.has("ttclid") || params?.has("li_fat_id")) return "Social";

  const ref = safeUrl(referrer);
  if (!ref) return "Direct";
  const host = ref.hostname.replace(/^www\./, "").toLowerCase();
  const landingHost = landing?.hostname.replace(/^www\./, "").toLowerCase();
  if (landingHost && host === landingHost) return "Direct";
  if (hostMatches(host, EMAIL_HOSTS)) return "Email";
  if (hostMatches(host, SEARCH_HOSTS)) return "Organic search";
  if (hostMatches(host, SOCIAL_HOSTS)) return "Social";
  return "Referral";
}
