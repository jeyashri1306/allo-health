import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getRedis, isRedisConfigured } from "@/lib/redis";

const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;
const PROCESSING_TTL_SECONDS = 60;
const POLL_INTERVAL_MS = 100;
const POLL_MAX_ATTEMPTS = 50;

export type IdempotentResult<T = unknown> = {
  statusCode: number;
  body: T;
};

export function getIdempotencyKey(request: NextRequest): string | null {
  return request.headers.get("Idempotency-Key")?.trim() || null;
}

function cacheKey(method: string, path: string, key: string) {
  return `idempotency:${method}:${path}:${key}`;
}

function processingKey(method: string, path: string, key: string) {
  return `${cacheKey(method, path, key)}:processing`;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Postgres fallback when Upstash is not configured (local dev). */
async function getIdempotentResponsePostgres<T>(
  key: string,
  method: string,
  path: string,
): Promise<IdempotentResult<T> | null> {
  const record = await prisma.idempotencyRecord.findUnique({
    where: { key_method_path: { key, method, path } },
  });

  if (!record) return null;
  if (record.expiresAt < new Date()) {
    await prisma.idempotencyRecord.delete({ where: { id: record.id } });
    return null;
  }

  return {
    statusCode: record.statusCode,
    body: record.body as T,
  };
}

async function storeIdempotentResponsePostgres(
  key: string,
  method: string,
  path: string,
  statusCode: number,
  body: unknown,
): Promise<void> {
  const expiresAt = new Date(Date.now() + IDEMPOTENCY_TTL_SECONDS * 1000);

  await prisma.idempotencyRecord.upsert({
    where: { key_method_path: { key, method, path } },
    create: {
      key,
      method,
      path,
      statusCode,
      body: body as object,
      expiresAt,
    },
    update: {
      statusCode,
      body: body as object,
      expiresAt,
    },
  });
}

export async function getIdempotentResponse<T>(
  key: string,
  method: string,
  path: string,
): Promise<IdempotentResult<T> | null> {
  const redis = getRedis();

  if (redis) {
    const cached = await redis.get<IdempotentResult<T>>(cacheKey(method, path, key));
    return cached ?? null;
  }

  return getIdempotentResponsePostgres<T>(key, method, path);
}

export async function storeIdempotentResponse(
  key: string,
  method: string,
  path: string,
  statusCode: number,
  body: unknown,
): Promise<void> {
  const redis = getRedis();

  if (redis) {
    await redis.set(cacheKey(method, path, key), { statusCode, body }, {
      ex: IDEMPOTENCY_TTL_SECONDS,
    });
    return;
  }

  await storeIdempotentResponsePostgres(key, method, path, statusCode, body);
}

/**
 * Run a handler once per idempotency key. Concurrent retries wait for the
 * in-flight request to finish, then receive the same cached response.
 */
export async function withIdempotency<T>(
  key: string,
  method: string,
  path: string,
  handler: () => Promise<IdempotentResult<T>>,
): Promise<IdempotentResult<T>> {
  const cached = await getIdempotentResponse<T>(key, method, path);
  if (cached) return cached;

  const redis = getRedis();

  if (!redis) {
    const result = await handler();
    await storeIdempotentResponse(key, method, path, result.statusCode, result.body);
    return result;
  }

  const procKey = processingKey(method, path, key);
  const acquired = await redis.set(procKey, "1", {
    nx: true,
    ex: PROCESSING_TTL_SECONDS,
  });

  if (!acquired) {
    for (let i = 0; i < POLL_MAX_ATTEMPTS; i++) {
      await sleep(POLL_INTERVAL_MS);
      const retry = await getIdempotentResponse<T>(key, method, path);
      if (retry) return retry;
    }
    throw new Error("Idempotency request timed out waiting for in-flight operation");
  }

  try {
    const cachedAgain = await getIdempotentResponse<T>(key, method, path);
    if (cachedAgain) return cachedAgain;

    const result = await handler();
    await storeIdempotentResponse(key, method, path, result.statusCode, result.body);
    return result;
  } finally {
    await redis.del(procKey);
  }
}

export { isRedisConfigured };
