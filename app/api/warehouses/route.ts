import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { listWarehouses } from "@/lib/inventory";

export async function GET() {
  try {
    const warehouses = await listWarehouses();
    return NextResponse.json({ warehouses });
  } catch (error) {
    return handleApiError(error);
  }
}
