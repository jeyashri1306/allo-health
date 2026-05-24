import type { Prisma } from "@prisma/client";
import { ReservationStatus } from "@prisma/client";
import { prisma } from "@/lib/db";

type TransactionClient = Prisma.TransactionClient;

/** Release a single pending reservation and return reserved units to available stock. */
export async function releaseReservation(
  tx: TransactionClient,
  reservationId: string,
): Promise<boolean> {
  const reservation = await tx.reservation.findUnique({
    where: { id: reservationId },
  });

  if (!reservation || reservation.status !== ReservationStatus.PENDING) {
    return false;
  }

  await tx.reservation.update({
    where: { id: reservationId },
    data: { status: ReservationStatus.RELEASED },
  });

  await tx.inventory.update({
    where: {
      productId_warehouseId: {
        productId: reservation.productId,
        warehouseId: reservation.warehouseId,
      },
    },
    data: {
      reservedUnits: { decrement: reservation.quantity },
    },
  });

  return true;
}

/** Release all pending reservations past their expiry (used by cron and lazy cleanup). */
export async function releaseExpiredReservations(): Promise<number> {
  const expired = await prisma.reservation.findMany({
    where: {
      status: ReservationStatus.PENDING,
      expiresAt: { lt: new Date() },
    },
    select: { id: true },
    take: 500,
  });

  let released = 0;
  for (const { id } of expired) {
    await prisma.$transaction(async (tx) => {
      const didRelease = await releaseReservation(tx, id);
      if (didRelease) released += 1;
    });
  }

  return released;
}

/** Lazy cleanup: release expired reservations touching a product/warehouse before reads/writes. */
export async function releaseExpiredForInventory(
  tx: TransactionClient,
  productId: string,
  warehouseId: string,
): Promise<void> {
  const expired = await tx.reservation.findMany({
    where: {
      productId,
      warehouseId,
      status: ReservationStatus.PENDING,
      expiresAt: { lt: new Date() },
    },
    select: { id: true },
  });

  for (const { id } of expired) {
    await releaseReservation(tx, id);
  }
}
