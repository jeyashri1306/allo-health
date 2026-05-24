import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { releaseReservationById } from "@/lib/inventory";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const reservation = await releaseReservationById(id);
    return NextResponse.json({ reservation });
  } catch (error) {
    return handleApiError(error);
  }
}
