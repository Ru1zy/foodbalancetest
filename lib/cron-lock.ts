import { randomUUID } from "node:crypto";
import prisma from "@/lib/prisma";

type CronLeasePayload = {
  owner: string;
  expiresAt: number;
};

function parseLease(raw: string | undefined): CronLeasePayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CronLeasePayload>;
    if (typeof parsed.owner === "string" && typeof parsed.expiresAt === "number") {
      return { owner: parsed.owner, expiresAt: parsed.expiresAt };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Serializes cron execution across both multiple replicas and overlapping external
 * triggers (e.g. GitHub Actions fallback + in-process Railway scheduler).
 *
 * Uses a short Postgres advisory-locked transaction only to acquire/release the
 * lease so long-running HTTP work (Google Sheets / Telegram) never holds an open
 * SQL transaction.
 */
export async function withCronLock<T>(
  jobName: string,
  fn: () => Promise<T>,
  ttlMs = 180_000,
): Promise<{ acquired: true; result: T } | { acquired: false }> {
  const lockKey = `cron_lock:${jobName}`;
  const owner = randomUUID();

  const acquired = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const existing = await tx.systemSetting.findUnique({ where: { key: lockKey } });
    const lease = parseLease(existing?.value);
    const now = Date.now();

    if (lease && lease.expiresAt > now) {
      return false;
    }

    const nextValue = JSON.stringify({ owner, expiresAt: now + ttlMs });
    await tx.systemSetting.upsert({
      where: { key: lockKey },
      create: { key: lockKey, value: nextValue },
      update: { value: nextValue },
    });
    return true;
  });

  if (!acquired) {
    return { acquired: false };
  }

  try {
    const result = await fn();
    return { acquired: true, result };
  } finally {
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
        const current = await tx.systemSetting.findUnique({ where: { key: lockKey } });
        const lease = parseLease(current?.value);
        if (lease && lease.owner === owner) {
          await tx.systemSetting.delete({ where: { key: lockKey } });
        }
      });
    } catch (releaseError) {
      console.error(`[cron-lock] Failed to release lease for ${jobName}:`, releaseError);
    }
  }
}
