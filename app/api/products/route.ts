import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api";
import { listProductsWithStock } from "@/lib/inventory";

export async function GET() {
  try {
    const products = await listProductsWithStock();
    return NextResponse.json({ products });
  } catch (error) {
    return handleApiError(error);
  }
}
