import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { StockUnit } from "../models/catalog.model";

export interface DashboardSummary {
  sales: {
    todayCount: number;
    todayTotal: number;
    monthCount: number;
    monthTotal: number;
    last7Days: { date: string; total: number }[];
    topProducts: { productId: string; name: string; unit: StockUnit; quantity: number }[];
  };
  stock: {
    insumosValue: number;
    criticalInsumos: { id: string; name: string; unit: StockUnit; currentStock: number; minStock: number }[];
    lowStockProducts: { id: string; name: string; unit: StockUnit; stock: number }[];
  };
  purchases: { pending: number; monthTotal: number };
  recipes: { active: number };
}

@Injectable({ providedIn: "root" })
export class DashboardService {
  private readonly http = inject(HttpClient);

  summary(): Observable<DashboardSummary> {
    return this.http.get<DashboardSummary>(`${API_BASE_URL}/dashboard/summary`);
  }
}
