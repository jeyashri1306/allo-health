import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { confirmReservation } from "@/lib/inventory";
import { getIdempotencyKey, withIdempotency } from "@/lib/idempotency";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  const path = `/api/reservations/${id}/confirm`;

  try {
    const idempotencyKey = getIdempotencyKey(request);

    const execute = async () => {
      const reservation = await confirmReservation(id);
      return { statusCode: 200, body: { reservation } };
    };

    if (idempotencyKey) {
      const result = await withIdempotency(idempotencyKey, "POST", path, execute);
      return NextResponse.json(result.body, { status: result.statusCode });
    }

    const result = await execute();
    return NextResponse.json(result.body, { status: result.statusCode });
  } catch (error) {
    return handleApiError(error);
  }
}
