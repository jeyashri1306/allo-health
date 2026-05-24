import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { handleApiError, jsonError } from "@/lib/api";
import { createReservation } from "@/lib/inventory";
import {
  getIdempotencyKey,
  getIdempotentResponse,
  withIdempotency,
} from "@/lib/idempotency";
import { createReservationSchema } from "@/lib/validations";

const PATH = "/api/reservations";

export async function POST(request: NextRequest) {
  try {
    const idempotencyKey = getIdempotencyKey(request);
    const body = await request.json();
    const parsed = createReservationSchema.safeParse(body);

    if (!parsed.success) {
      return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
    }

    const execute = async () => {
      const reservation = await createReservation({
        ...parsed.data,
        idempotencyKey: idempotencyKey ?? undefined,
      });
      return { statusCode: 201, body: { reservation } };
    };

    if (idempotencyKey) {
      const result = await withIdempotency(idempotencyKey, "POST", PATH, execute);
      return NextResponse.json(result.body, { status: result.statusCode });
    }

    const result = await execute();
    return NextResponse.json(result.body, { status: result.statusCode });
  } catch (error) {
    if (
      getIdempotencyKey(request) &&
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const key = getIdempotencyKey(request)!;
      const cached = await getIdempotentResponse(key, "POST", PATH);
      if (cached) {
        return NextResponse.json(cached.body, { status: cached.statusCode });
      }
    }
    return handleApiError(error);
  }
}
