import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { desc, eq, sql } from "drizzle-orm";
import { trackingSites } from "../drizzle/schema";
import { getDb } from "./db";

export type SiteRow = { id: number; name: string; siteKey: string; domain: string | null; createdAt: string; lastHitAt: string | null; sessions30d: number };

const SAMPLE_SITE: SiteRow = { id: 0, name: "Sample property site", siteKey: "site_sample_preview", domain: "example.com", createdAt: new Date(Date.now() - 40 * 86400_000).toISOString(), lastHitAt: new Date(Date.now() - 180_000).toISOString(), sessions30d: 5210 };

export function normalizeDomain(input: string) {
  const trimmed = input.trim().toLowerCase();
  const host = (() => {
    try {
      return new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`).hostname;
    } catch {
      return "";
    }
  })();
  const bare = host.replace(/^www\./, "");
  if (!bare || !/^[a-z0-9.-]+\.[a-z]{2,}$|^localhost$/.test(bare)) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter a valid domain, e.g. example.com" });
  return bare;
}

export async function listSites(): Promise<{ isSample: boolean; sites: SiteRow[] }> {
  const db = await getDb();
  if (!db) return { isSample: true, sites: [SAMPLE_SITE] };
  const sites = await db.select().from(trackingSites).orderBy(desc(trackingSites.createdAt));
  const [stats] = (await db.execute(sql`
    SELECT siteId, UNIX_TIMESTAMP(MAX(endedAt)) AS lastHit,
      SUM(CASE WHEN startedAt >= FROM_UNIXTIME(${Math.floor(Date.now() / 1000) - 30 * 86400}) THEN 1 ELSE 0 END) AS recent
    FROM sessions WHERE siteId IS NOT NULL GROUP BY siteId`)) as unknown as [{ siteId: number; lastHit: number | null; recent: string | null }[]];
  const bySite = new Map(stats.map(row => [Number(row.siteId), row]));
  return {
    isSample: false,
    sites: sites.map(site => {
      const row = bySite.get(site.id);
      return {
        id: site.id,
        name: site.name,
        siteKey: site.siteKey,
        domain: site.domain,
        createdAt: site.createdAt.toISOString(),
        lastHitAt: row?.lastHit ? new Date(Number(row.lastHit) * 1000).toISOString() : null,
        sessions30d: Number(row?.recent ?? 0),
      };
    }),
  };
}

export async function createSite(input: { name: string; domain: string }) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to register sites" });
  const domain = normalizeDomain(input.domain);
  const siteKey = `site_${crypto.randomBytes(9).toString("base64url")}`;
  await db.insert(trackingSites).values({ name: input.name.trim(), domain, siteKey });
  const [site] = await db.select().from(trackingSites).where(eq(trackingSites.siteKey, siteKey)).limit(1);
  return site;
}

export async function deleteSite(id: number) {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Connect a database to manage sites" });
  await db.delete(trackingSites).where(eq(trackingSites.id, id));
  return { success: true };
}
