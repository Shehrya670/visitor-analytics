import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { analyticsRouter } from "./routers/analytics";
import { insightsRouter } from "./routers/insights";
import { trackingRouter } from "./routers/tracking";
import { webhooksRouter } from "./routers/webhooks";
import { sitesRouter } from "./routers/sites";
import { isSampleMode } from "./_core/trpc";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    /** What the current viewer may do; drives the dashboard's access gate. */
    access: publicProcedure.query(({ ctx }) => ({
      sampleMode: isSampleMode(),
      signedIn: Boolean(ctx.user),
      isAdmin: ctx.user?.role === "admin",
      canView: isSampleMode() || ctx.user?.role === "admin",
    })),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  analytics: analyticsRouter,
  tracking: trackingRouter,
  webhooks: webhooksRouter,
  insights: insightsRouter,
  sites: sitesRouter,
});

export type AppRouter = typeof appRouter;
