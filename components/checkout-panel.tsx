"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
import type { ApiError, Reservation } from "@/lib/types";

function formatCountdown(ms: number) {
  if (ms <= 0) return "0:00";
  const totalSec = Math.ceil(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, "0")}`;
}

function statusVariant(status: Reservation["status"]) {
  switch (status) {
    case "PENDING":
      return "secondary" as const;
    case "CONFIRMED":
      return "success" as const;
    case "RELEASED":
      return "outline" as const;
  }
}

export function CheckoutPanel({ reservationId }: { reservationId: string }) {
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<"confirm" | "cancel" | null>(
    null,
  );
  const [now, setNow] = useState(() => Date.now());

  const fetchReservation = useCallback(async () => {
    try {
      const res = await fetch(`/api/reservations/${reservationId}`);
      const data = await res.json();

      if (!res.ok) {
        const message =
          (data as ApiError).error ??
          (res.status === 410
            ? "Reservation has expired (410)"
            : `Failed to load reservation (${res.status})`);
        setError(message);
        setReservation(null);
        return;
      }

      setError(null);
      setReservation((data as { reservation: Reservation }).reservation);
    } catch {
      setError("Failed to load reservation");
    } finally {
      setLoading(false);
    }
  }, [reservationId]);

  useEffect(() => {
    void fetchReservation();
    const poll = setInterval(() => void fetchReservation(), 5000);
    return () => clearInterval(poll);
  }, [fetchReservation]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const expiresAt = reservation ? new Date(reservation.expiresAt).getTime() : 0;
  const remainingMs =
    reservation?.status === "PENDING" ? expiresAt - now : 0;
  const expired =
    reservation?.status === "PENDING" && remainingMs <= 0;

  async function handleConfirm() {
    setActionLoading("confirm");
    setActionError(null);

    try {
      const res = await fetch(`/api/reservations/${reservationId}/confirm`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok) {
        const message =
          (data as ApiError).error ??
          (res.status === 410
            ? "Reservation has expired (410)"
            : `Confirm failed (${res.status})`);
        setActionError(message);
        await fetchReservation();
        return;
      }

      setReservation((data as { reservation: Reservation }).reservation);
    } catch {
      setActionError("Network error while confirming.");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleCancel() {
    setActionLoading("cancel");
    setActionError(null);

    try {
      const res = await fetch(`/api/reservations/${reservationId}/release`, {
        method: "POST",
      });
      const data = await res.json();

      if (!res.ok) {
        setActionError(
          (data as ApiError).error ?? `Cancel failed (${res.status})`,
        );
        return;
      }

      setReservation((data as { reservation: Reservation }).reservation);
    } catch {
      setActionError("Network error while cancelling.");
    } finally {
      setActionLoading(null);
    }
  }

  if (loading) {
    return <p className="text-muted-foreground">Loading checkout…</p>;
  }

  if (error && !reservation) {
    return (
      <div className="space-y-4">
        <Alert variant="destructive">{error}</Alert>
        <Link href="/">
          <Button variant="outline">Back to catalog</Button>
        </Link>
      </div>
    );
  }

  if (!reservation) return null;

  const isPending = reservation.status === "PENDING" && !expired;

  return (
    <div className="mx-auto max-w-lg space-y-6">
      {actionError && (
        <Alert variant="destructive" role="alert">
          {actionError}
        </Alert>
      )}

      {(expired || error) && reservation.status === "PENDING" && (
        <Alert variant="destructive">
          This reservation has expired. Stock has been released back to the catalog.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle>Checkout</CardTitle>
              <CardDescription>Reservation {reservation.id}</CardDescription>
            </div>
            <Badge variant={statusVariant(reservation.status)}>
              {expired && reservation.status === "PENDING"
                ? "EXPIRED"
                : reservation.status}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Product</dt>
              <dd className="font-medium">{reservation.product.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Warehouse</dt>
              <dd>{reservation.warehouse.name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Quantity</dt>
              <dd>{reservation.quantity}</dd>
            </div>
          </dl>

          {isPending && (
            <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Time remaining
              </p>
              <p className="mt-1 font-mono text-3xl font-semibold tabular-nums">
                {formatCountdown(remainingMs)}
              </p>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              className="flex-1"
              disabled={!isPending || actionLoading !== null}
              onClick={() => void handleConfirm()}
            >
              {actionLoading === "confirm"
                ? "Confirming…"
                : "Confirm purchase"}
            </Button>
            <Button
              className="flex-1"
              variant="outline"
              disabled={!isPending || actionLoading !== null}
              onClick={() => void handleCancel()}
            >
              {actionLoading === "cancel" ? "Cancelling…" : "Cancel"}
            </Button>
          </div>

          {reservation.status === "CONFIRMED" && (
            <p className="text-center text-sm text-emerald-700 dark:text-emerald-400">
              Payment confirmed — stock permanently decremented.
            </p>
          )}

          {reservation.status === "RELEASED" && (
            <p className="text-center text-sm text-muted-foreground">
              Reservation cancelled — units returned to available stock.
            </p>
          )}

          <Link href="/" className="block">
            <Button variant="ghost" className="w-full">
              Back to catalog
            </Button>
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
