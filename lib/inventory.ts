import { ReservationStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { releaseExpiredForInventory, releaseReservation } from "@/lib/expiry";
import { withInventoryLock, withReservationLock } from "@/lib/lock";
import {
  InsufficientStockError,
  InvalidReservationStateError,
  ReservationExpiredError,
  ReservationNotFoundError,
} from "@/lib/errors";
import { RESERVATION_TTL_MS } from "@/lib/validations";

export type ProductWithStock = {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  stockByWarehouse: {
    warehouseId: string;
    warehouseName: string;
    warehouseCode: string;
    totalUnits: number;
    reservedUnits: number;
    availableUnits: number;
  }[];
};

export async function listProductsWithStock(): Promise<ProductWithStock[]> {
  await prisma.$transaction(async (tx) => {
    const inventories = await tx.inventory.findMany({
      select: { productId: true, warehouseId: true },
    });
    for (const inv of inventories) {
      await releaseExpiredForInventory(tx, inv.productId, inv.warehouseId);
    }
  });

  const products = await prisma.product.findMany({
    include: {
      inventory: {
        include: { warehouse: true },
      },
    },
    orderBy: { name: "asc" },
  });

  return products.map((product) => ({
    id: product.id,
    name: product.name,
    sku: product.sku,
    description: product.description,
    stockByWarehouse: product.inventory.map((inv) => ({
      warehouseId: inv.warehouseId,
      warehouseName: inv.warehouse.name,
      warehouseCode: inv.warehouse.code,
      totalUnits: inv.totalUnits,
      reservedUnits: inv.reservedUnits,
      availableUnits: inv.totalUnits - inv.reservedUnits,
    })),
  }));
}

export async function listWarehouses() {
  return prisma.warehouse.findMany({
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      createdAt: true,
    },
  });
}

/**
 * Reserve stock under a Redis distributed lock (per SKU + warehouse) and an
 * atomic conditional UPDATE so concurrent requests for the last unit cannot
 * both succeed — even across multiple serverless instances.
 */
export async function createReservation(input: {
  productId: string;
  warehouseId: string;
  quantity: number;
  idempotencyKey?: string;
}) {
  return withInventoryLock(input.productId, input.warehouseId, () =>
    createReservationInDb(input),
  );
}

async function createReservationInDb(input: {
  productId: string;
  warehouseId: string;
  quantity: number;
  idempotencyKey?: string;
}) {
  const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS);

  return prisma.$transaction(async (tx) => {
    await releaseExpiredForInventory(
      tx,
      input.productId,
      input.warehouseId,
    );

    const updated = await tx.$executeRaw`
      UPDATE "Inventory"
      SET "reservedUnits" = "reservedUnits" + ${input.quantity}
      WHERE "productId" = ${input.productId}
        AND "warehouseId" = ${input.warehouseId}
        AND "totalUnits" - "reservedUnits" >= ${input.quantity}
    `;

    if (updated === 0) {
      throw new InsufficientStockError();
    }

    return tx.reservation.create({
      data: {
        productId: input.productId,
        warehouseId: input.warehouseId,
        quantity: input.quantity,
        expiresAt,
        idempotencyKey: input.idempotencyKey,
        status: ReservationStatus.PENDING,
      },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });
  });
}

export async function getReservation(id: string) {
  const reservation = await prisma.reservation.findUnique({
    where: { id },
    include: {
      product: { select: { id: true, name: true, sku: true } },
      warehouse: { select: { id: true, name: true, code: true } },
    },
  });

  if (!reservation) {
    throw new ReservationNotFoundError();
  }

  if (
    reservation.status === ReservationStatus.PENDING &&
    reservation.expiresAt < new Date()
  ) {
    await prisma.$transaction(async (tx) => {
      await releaseReservation(tx, id);
    });
    throw new ReservationExpiredError();
  }

  return reservation;
}

export async function confirmReservation(id: string) {
  return withReservationLock(id, () => confirmReservationInDb(id));
}

async function confirmReservationInDb(id: string) {
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id } });

    if (!reservation) {
      throw new ReservationNotFoundError();
    }

    if (reservation.status === ReservationStatus.CONFIRMED) {
      return reservation;
    }

    if (reservation.status !== ReservationStatus.PENDING) {
      throw new InvalidReservationStateError();
    }

    if (reservation.expiresAt < new Date()) {
      await releaseReservation(tx, id);
      throw new ReservationExpiredError();
    }

    await tx.reservation.update({
      where: { id },
      data: { status: ReservationStatus.CONFIRMED },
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
        totalUnits: { decrement: reservation.quantity },
      },
    });

    return tx.reservation.findUniqueOrThrow({
      where: { id },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });
  });
}

export async function releaseReservationById(id: string) {
  return withReservationLock(id, () => releaseReservationByIdInDb(id));
}

async function releaseReservationByIdInDb(id: string) {
  return prisma.$transaction(async (tx) => {
    const reservation = await tx.reservation.findUnique({ where: { id } });

    if (!reservation) {
      throw new ReservationNotFoundError();
    }

    if (reservation.status === ReservationStatus.RELEASED) {
      return reservation;
    }

    if (reservation.status !== ReservationStatus.PENDING) {
      throw new InvalidReservationStateError();
    }

    await releaseReservation(tx, id);

    return tx.reservation.findUniqueOrThrow({
      where: { id },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });
  });
}
