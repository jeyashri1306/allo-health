import { NextResponse } from "next/server";
import { getRedis, isRedisConfigured } from "@/lib/redis";

export async function GET() {
  const configured = isRedisConfigured();

  if (!configured) {
    return NextResponse.json({
      redis: {
        configured: false,
        connected: false,
        message:
          "Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in .env",
      },
    });
  }

  const redis = getRedis()!;

  try {
    const testKey = "health:ping";
    const value = `ok-${Date.now()}`;
    await redis.set(testKey, value, { ex: 10 });
    const read = await redis.get<string>(testKey);

    return NextResponse.json({
      redis: {
        configured: true,
        connected: read === value,
        message:
          read === value
            ? "Upstash Redis is connected and read/write works"
            : "Redis responded but read value did not match",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        redis: {
          configured: true,
          connected: false,
          message: error instanceof Error ? error.message : "Redis ping failed",
        },
      },
      { status: 503 },
    );
  }
}
