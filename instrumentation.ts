export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DISABLE_INTERNAL_CRON === "true") return;

  const { startInternalCronScheduler } = await import("./lib/cron-scheduler");
  startInternalCronScheduler();
}
