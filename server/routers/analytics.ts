import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { workspaceProcedure, router } from "../_core/trpc";
import { getActivity, getAnalyticsOverview, getSegments, getVisitorDetail, listVisitors } from "../analytics";

const range = z.enum(["24h", "7d", "30d"]);

export const analyticsRouter = router({
  overview: workspaceProcedure
    .input(z.object({ range: range.default("7d") }).optional())
    .query(({ input }) => getAnalyticsOverview(input?.range ?? "7d")),
  activity: workspaceProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(40), category: z.string().max(80).default("all") }).optional())
    .query(({ input }) => getActivity(input?.limit ?? 40, input?.category ?? "all")),
  visitors: workspaceProcedure
    .input(z.object({ search: z.string().max(160).default(""), status: z.enum(["all", "active", "returning", "new"]).default("all") }).optional())
    .query(({ input }) => listVisitors(input?.search ?? "", input?.status ?? "all")),
  visitor: workspaceProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const detail = await getVisitorDetail(input.id);
      if (!detail) throw new TRPCError({ code: "NOT_FOUND", message: "Visitor not found" });
      return detail;
    }),
  segments: workspaceProcedure
    .input(z.object({ range: range.default("30d") }).optional())
    .query(({ input }) => getSegments(input?.range ?? "30d")),
});
