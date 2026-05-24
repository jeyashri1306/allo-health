"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ApiError, Product } from "@/lib/types";

export function ProductCatalog() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reserveError, setReserveError] = useState<string | null>(null);
  const [reservingKey, setReservingKey] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/products");
      if (!res.ok) {
        const data = (await res.json()) as ApiError;
        throw new Error(data.error ?? "Failed to load products");
      }
      const data = (await res.json()) as { products: Product[] };
      setProducts(data.products);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load products");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function handleReserve(productId: string, warehouseId: string) {
    const key = `${productId}:${warehouseId}`;
    setReservingKey(key);
    setReserveError(null);

    try {
      const res = await fetch("/api/reservations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, warehouseId, quantity: 1 }),
      });

      const data = await res.json();

      if (!res.ok) {
        const message =
          (data as ApiError).error ??
          (res.status === 409
            ? "Not enough stock available (409)"
            : `Reservation failed (${res.status})`);
        setReserveError(message);
        await loadProducts();
        return;
      }

      const { reservation } = data as { reservation: { id: string } };
      router.push(`/checkout/${reservation.id}`);
    } catch {
      setReserveError("Network error while reserving. Please try again.");
    } finally {
      setReservingKey(null);
    }
  }

  if (loading) {
    return <p className="text-muted-foreground">Loading inventory…</p>;
  }

  if (error) {
    return (
      <Alert variant="destructive">
        {error}
        <Button variant="outline" size="sm" className="mt-3" onClick={loadProducts}>
          Retry
        </Button>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {reserveError && (
        <Alert variant="destructive" role="alert">
          <strong className="font-medium">Could not reserve:</strong> {reserveError}
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {products.map((product) => (
          <Card key={product.id}>
            <CardHeader>
              <CardTitle>{product.name}</CardTitle>
              <CardDescription>
                SKU {product.sku}
                {product.description ? ` · ${product.description}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {product.stockByWarehouse.map((stock) => {
                const key = `${product.id}:${stock.warehouseId}`;
                const low = stock.availableUnits <= 2;

                return (
                  <div
                    key={stock.warehouseId}
                    className="flex flex-col gap-2 rounded-lg border border-border p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {stock.warehouseName}
                      </span>
                      <Badge variant={stock.availableUnits > 0 ? "secondary" : "destructive"}>
                        {stock.availableUnits} available
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {stock.totalUnits} total · {stock.reservedUnits} reserved
                      {low && stock.availableUnits > 0 && " · low stock"}
                    </p>
                    <Button
                      size="sm"
                      disabled={
                        stock.availableUnits < 1 || reservingKey === key
                      }
                      onClick={() =>
                        void handleReserve(product.id, stock.warehouseId)
                      }
                    >
                      {reservingKey === key ? "Reserving…" : "Reserve"}
                    </Button>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>

      <p className="text-center text-sm text-muted-foreground">
        Reservations hold stock for 10 minutes.{" "}
        <Link href="/" className="underline">
          Refresh catalog
        </Link>
      </p>
    </div>
  );
}
