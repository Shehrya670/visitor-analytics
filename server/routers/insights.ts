import { workspaceProcedure, router } from "../_core/trpc";
import { getInsights } from "../insights";

export const insightsRouter = router({
  list: workspaceProcedure.query(() => getInsights(false)),
  refresh: workspaceProcedure.mutation(() => getInsights(true)),
});
