import { NextResponse } from "next/server";
import {
  InsufficientStockError,
  InvalidReservationStateError,
  LockAcquisitionError,
  ReservationExpiredError,
  ReservationNotFoundError,
} from "@/lib/errors";

export function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof InsufficientStockError) {
    return jsonError(error.message, 409);
  }
  if (error instanceof ReservationExpiredError) {
    return jsonError(error.message, 410);
  }
  if (error instanceof ReservationNotFoundError) {
    return jsonError(error.message, 404);
  }
  if (error instanceof InvalidReservationStateError) {
    return jsonError(error.message, 400);
  }
  if (error instanceof LockAcquisitionError) {
    return jsonError(error.message, 503);
  }

  console.error(error);
  return jsonError("Internal server error", 500);
}
