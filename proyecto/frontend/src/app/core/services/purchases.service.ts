import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Purchase } from "../models/catalog.model";

export interface PurchasePayload {
  supplierId: string;
  purchaseDate: string;
  warehouse?: string;
  notes?: string;
  received: boolean;
  items: { insumoId: string; quantity: number; unitCost: number }[];
}

export interface PurchasesResponse {
  purchases: Purchase[];
  metrics: { monthlyTotal: number; pending: number };
}

@Injectable({ providedIn: "root" })
export class PurchasesService {
  private readonly http = inject(HttpClient);

  list(params?: { status?: string; supplierId?: string }): Observable<PurchasesResponse> {
    const query = new URLSearchParams();
    if (params?.status) query.set("status", params.status);
    if (params?.supplierId) query.set("supplierId", params.supplierId);
    const qs = query.toString();
    return this.http.get<PurchasesResponse>(`${API_BASE_URL}/purchases${qs ? "?" + qs : ""}`);
  }

  create(payload: PurchasePayload): Observable<{ purchase: Purchase }> {
    return this.http.post<{ purchase: Purchase }>(`${API_BASE_URL}/purchases`, payload);
  }

  receive(id: string): Observable<{ purchase: Purchase }> {
    return this.http.patch<{ purchase: Purchase }>(`${API_BASE_URL}/purchases/${id}/receive`, {});
  }
}
