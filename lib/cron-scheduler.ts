import {
  getUtcMinuteKey,
  INTERNAL_CRON_JOBS,
  matchesUtcCron,
} from "@/lib/cron-schedule";

declare global {
  var __fbInternalCronStarted: boolean | undefined;
}

const STARTUP_WARMUP_MS = 25_000;
const TICK_INTERVAL_MS = 15_000;
const JOB_TIMEOUT_MS = 120_000;

export function startInternalCronScheduler() {
  if (globalThis.__fbInternalCronStarted) {
    return;
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    console.warn("[cron] CRON_SECRET missing — internal scheduler disabled");
    return;
  }

  globalThis.__fbInternalCronStarted = true;

  const port = process.env.PORT?.trim() || "3000";
  const baseUrl = `http://127.0.0.1:${port}`;
  let lastCheckedMinute = "";
  const runningJobs = new Set<string>();

  const runJob = async (jobName: string) => {
    try {
      const res = await fetch(`${baseUrl}/api/cron/${jobName}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${cronSecret}`,
        },
        signal: AbortSignal.timeout(JOB_TIMEOUT_MS),
      });
      console.log(`[cron] ${jobName} -> HTTP ${res.status}`);
    } catch (err) {
      console.error(`[cron] ${jobName} failed:`, err);
    } finally {
      runningJobs.delete(jobName);
    }
  };

  const tick = () => {
    const now = new Date();
    const minuteKey = getUtcMinuteKey(now);
    if (minuteKey === lastCheckedMinute) {
      return;
    }
    lastCheckedMinute = minuteKey;

    for (const job of INTERNAL_CRON_JOBS) {
      if (!matchesUtcCron(job.schedule, now)) continue;
      if (runningJobs.has(job.name)) continue;

      runningJobs.add(job.name);
      void runJob(job.name);
    }
  };

  console.log(
    `[cron] Internal UTC scheduler registered (${INTERNAL_CRON_JOBS.length} jobs, warmup ${STARTUP_WARMUP_MS / 1000}s)`,
  );

  const warmupTimer = setTimeout(() => {
    tick();
    const intervalTimer = setInterval(tick, TICK_INTERVAL_MS);
    intervalTimer.unref();
  }, STARTUP_WARMUP_MS);
  warmupTimer.unref();
}
