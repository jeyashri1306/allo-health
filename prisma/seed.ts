import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.idempotencyRecord.deleteMany();
  await prisma.reservation.deleteMany();
  await prisma.inventory.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();

  const [east, west] = await Promise.all([
    prisma.warehouse.create({
      data: { name: "East Coast DC", code: "EAST" },
    }),
    prisma.warehouse.create({
      data: { name: "West Coast DC", code: "WEST" },
    }),
  ]);

  const products = await Promise.all([
    prisma.product.create({
      data: {
        name: "Organic Cotton Tee",
        sku: "TEE-001",
        description: "Soft everyday tee — popular SKU for concurrency demos.",
      },
    }),
    prisma.product.create({
      data: {
        name: "Trail Running Shoes",
        sku: "SHOE-204",
        description: "Lightweight trail shoe with limited stock.",
      },
    }),
    prisma.product.create({
      data: {
        name: "Stainless Water Bottle",
        sku: "BOTTLE-88",
        description: "32oz insulated bottle.",
      },
    }),
  ]);

  const [tee, shoes, bottle] = products;

  await prisma.inventory.createMany({
    data: [
      { productId: tee.id, warehouseId: east.id, totalUnits: 3, reservedUnits: 0 },
      { productId: tee.id, warehouseId: west.id, totalUnits: 12, reservedUnits: 0 },
      { productId: shoes.id, warehouseId: east.id, totalUnits: 1, reservedUnits: 0 },
      { productId: shoes.id, warehouseId: west.id, totalUnits: 8, reservedUnits: 0 },
      { productId: bottle.id, warehouseId: east.id, totalUnits: 50, reservedUnits: 0 },
      { productId: bottle.id, warehouseId: west.id, totalUnits: 40, reservedUnits: 0 },
    ],
  });

  console.log("Seed complete:");
  console.log(`  Warehouses: ${east.code}, ${west.code}`);
  console.log(`  Products: ${products.map((p) => p.sku).join(", ")}`);
  console.log("  Tip: Trail Running Shoes @ EAST has only 1 unit — great for 409 testing.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
