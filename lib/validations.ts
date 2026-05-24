import { z } from "zod";

export const createReservationSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  quantity: z.number().int().positive().max(1000),
});

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const RESERVATION_TTL_MS = 10 * 60 * 1000;
