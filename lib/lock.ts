import { Lock } from "@upstash/lock";
import { LockAcquisitionError } from "@/lib/errors";
import { getRedis } from "@/lib/redis";

const LOCK_LEASE_MS = 15_000;

type LockOptions = {
  attempts?: number;
  delay?: number;
};

async function withLock<T>(
  lockId: string,
  fn: () => Promise<T>,
  options?: LockOptions,
): Promise<T> {
  const redis = getRedis();

  // Without Redis, rely on Postgres atomic UPDATE (local dev fallback).
  if (!redis) return fn();

  const lock = new Lock({
    id: lockId,
    redis,
    lease: LOCK_LEASE_MS,
    retry: {
      attempts: options?.attempts ?? 25,
      delay: options?.delay ?? 80,
    },
  });

  const acquired = await lock.acquire();
  if (!acquired) {
    throw new LockAcquisitionError();
  }

  try {
    return await fn();
  } finally {
    await lock.release();
  }
}

/** Serialize reserve operations per product + warehouse across serverless instances. */
export function withInventoryLock<T>(
  productId: string,
  warehouseId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withLock(`inventory:${productId}:${warehouseId}`, fn);
}

/** Serialize confirm / release for a single reservation. */
export function withReservationLock<T>(
  reservationId: string,
  fn: () => Promise<T>,
): Promise<T> {
  return withLock(`reservation:${reservationId}`, fn);
}
