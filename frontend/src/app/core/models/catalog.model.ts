export interface Category {
  id: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockUnit = "KG" | "G" | "L" | "ML" | "PIEZA";

export interface Supplier {
  id: string;
  name: string;
  contact: string;
  email: string;
  phone: string;
  active: boolean;
}

export interface Insumo {
  id: string;
  name: string;
  unit: StockUnit;
  minStock: string;
  currentStock: string;
  baseCost: string;
  active: boolean;
  supplierId: string;
  supplier: Supplier;
  stockStatus: "critico" | "suficiente";
}

export interface Product {
  id: string;
  name: string;
  description: string;
  type: string;
  imageUrl: string | null;
  price: string;
  stock: string;
  unit: StockUnit;
  active: boolean;
  categoryId: string;
  category: Category;
}

export interface SaleTicket {
  id: string;
  ticketNo: number;
  storeName: string;
  cashierName: string;
  date: string;
  total: number;
  items: { productName: string; quantity: number; unitPrice: number }[];
}
