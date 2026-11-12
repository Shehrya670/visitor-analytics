import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { getInsights } from "../insights";

export const insightsRouter = router({
  list: publicProcedure.input(z.object({ refresh: z.boolean().default(false) }).optional()).query(({ input }) => getInsights(input?.refresh ?? false)),
  refresh: publicProcedure.mutation(() => getInsights(true)),
});
