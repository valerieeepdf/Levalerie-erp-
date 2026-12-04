import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { SaleSummary, SaleTicket } from "../models/catalog.model";

export interface SalesHistoryResponse {
  sales: SaleSummary[];
  metrics: { count: number; total: number };
}

@Injectable({ providedIn: "root" })
export class SalesService {
  private readonly http = inject(HttpClient);

  checkout(items: { productId: string; quantity: number }[]): Observable<{ sale: SaleTicket }> {
    return this.http.post<{ sale: SaleTicket }>(`${API_BASE_URL}/sales`, { items });
  }

  list(params?: { from?: string; to?: string }): Observable<SalesHistoryResponse> {
    const query = new URLSearchParams();
    if (params?.from) query.set("from", params.from);
    if (params?.to) query.set("to", params.to);
    const qs = query.toString();
    return this.http.get<SalesHistoryResponse>(`${API_BASE_URL}/sales${qs ? "?" + qs : ""}`);
  }

  getTicket(id: string): Observable<{ sale: SaleTicket }> {
    return this.http.get<{ sale: SaleTicket }>(`${API_BASE_URL}/sales/${id}`);
  }
}
