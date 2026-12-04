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

export interface RecipeItem {
  id: string;
  insumoId: string;
  quantity: string;
  insumo: Insumo;
}

export interface Recipe {
  id: string;
  name: string;
  instructions: string;
  yieldQty: string;
  yieldUnit: StockUnit;
  active: boolean;
  productId: string;
  product: Product;
  items: RecipeItem[];
  ingredientCount: number;
  totalCost: number;
  unitCost: number;
  productStock: number;
  possibleBatches: number;
}

export type PurchaseStatus = "PENDIENTE" | "RECIBIDA";

export interface PurchaseItem {
  id: string;
  insumoId: string;
  quantity: string;
  unitCost: string;
  insumo: Insumo;
}

export interface Purchase {
  id: string;
  folio: number;
  supplierId: string;
  supplier: Supplier;
  purchaseDate: string;
  warehouse: string;
  status: PurchaseStatus;
  notes: string | null;
  total: string;
  createdBy: { id: string; name: string };
  receivedAt: string | null;
  createdAt: string;
  items: PurchaseItem[];
}

export interface SaleSummary {
  id: string;
  ticketNo: number;
  date: string;
  total: number;
  cashierName: string;
  itemCount: number;
}
