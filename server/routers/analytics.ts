import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getAnalyticsOverview, getVisitorDetail, listVisitors } from "../db";

export const analyticsRouter = router({
  overview: publicProcedure
    .input(z.object({ range: z.enum(["24h", "7d", "30d"]).default("7d") }).optional())
    .query(({ input }) => getAnalyticsOverview(input?.range)),
  visitors: publicProcedure
    .input(z.object({ search: z.string().default(""), status: z.enum(["all", "active", "returning", "new"]).default("all") }).optional())
    .query(({ input }) => listVisitors(input?.search ?? "", input?.status ?? "all")),
  visitor: publicProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(({ input }) => getVisitorDetail(input.id)),
});
