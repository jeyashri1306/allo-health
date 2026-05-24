import { ProductCatalog } from "@/components/product-catalog";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="space-y-2">
        <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
          Allo Health
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Inventory & reservations
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          Reserve units at checkout for 10 minutes. Confirm to fulfill, or cancel
          to release stock back to other shoppers.
        </p>
      </header>
      <ProductCatalog />
    </main>
  );
}
