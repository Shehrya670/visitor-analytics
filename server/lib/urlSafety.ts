import { lookup } from "node:dns/promises";
import net from "node:net";
import { ENV } from "../_core/env";

/**
 * Guards outbound webhook requests against SSRF: destinations must be http(s)
 * (https in production) and must not resolve to loopback, private, link-local
 * or otherwise internal address space.
 */
export class UnsafeUrlError extends Error {}

function isPrivateIPv4(ip: string) {
  const [a, b] = ip.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  );
}

function isPrivateIPv6(ip: string) {
  const value = ip.toLowerCase();
  if (value === "::" || value === "::1") return true;
  if (value.startsWith("::ffff:")) return isPrivateIPv4(value.slice(7));
  return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(value);
}

export function isPrivateAddress(ip: string) {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIPv4(ip);
  if (family === 6) return isPrivateIPv6(ip);
  return true;
}

export async function assertSafeOutboundUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError("Destination URL is not valid");
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && !ENV.isProduction)) {
    throw new UnsafeUrlError(ENV.isProduction ? "Destination must use https" : "Destination must use http or https");
  }
  if (url.username || url.password) throw new UnsafeUrlError("Credentials in the destination URL are not allowed");

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".internal") || hostname.endsWith(".local")) {
    throw new UnsafeUrlError("Destination must be a public host");
  }
  const addresses = net.isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true }).catch(() => {
    throw new UnsafeUrlError("Destination host could not be resolved");
  });
  if (!addresses.length || addresses.some(entry => isPrivateAddress(entry.address))) {
    throw new UnsafeUrlError("Destination must resolve to a public IP address");
  }
  return url;
}
