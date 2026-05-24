export type StockByWarehouse = {
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  totalUnits: number;
  reservedUnits: number;
  availableUnits: number;
};

export type Product = {
  id: string;
  name: string;
  sku: string;
  description: string | null;
  stockByWarehouse: StockByWarehouse[];
};

export type Reservation = {
  id: string;
  productId: string;
  warehouseId: string;
  quantity: number;
  status: "PENDING" | "CONFIRMED" | "RELEASED";
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  product: { id: string; name: string; sku: string };
  warehouse: { id: string; name: string; code: string };
};

export type ApiError = { error: string };
