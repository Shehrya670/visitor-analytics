import { z } from "zod";
import { workspaceProcedure, router } from "../_core/trpc";
import { createSite, deleteSite, listSites } from "../sites";

export const sitesRouter = router({
  list: workspaceProcedure.query(() => listSites()),
  create: workspaceProcedure
    .input(z.object({ name: z.string().trim().min(2).max(160), domain: z.string().trim().min(3).max(255) }))
    .mutation(({ input }) => createSite(input)),
  delete: workspaceProcedure.input(z.object({ id: z.number().int().positive() })).mutation(({ input }) => deleteSite(input.id)),
});
