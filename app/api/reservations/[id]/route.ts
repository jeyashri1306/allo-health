import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { getReservation } from "@/lib/inventory";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const reservation = await getReservation(id);
    return NextResponse.json({ reservation });
  } catch (error) {
    return handleApiError(error);
  }
}
