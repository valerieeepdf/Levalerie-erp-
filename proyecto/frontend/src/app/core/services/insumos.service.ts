import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Insumo } from "../models/catalog.model";

export interface InsumoPayload {
  name: string;
  unit: string;
  minStock: number;
  baseCost: number;
  supplierId: string;
}

@Injectable({ providedIn: "root" })
export class InsumosService {
  private readonly http = inject(HttpClient);

  list(params?: { search?: string; supplierId?: string; stockStatus?: string }) {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.supplierId) query.set("supplierId", params.supplierId);
    if (params?.stockStatus) query.set("stockStatus", params.stockStatus);
    const qs = query.toString();
    return this.http.get<{ insumos: Insumo[]; metrics: { total: number; stockValue: number } }>(
      `${API_BASE_URL}/insumos${qs ? "?" + qs : ""}`,
    );
  }

  create(payload: InsumoPayload & { initialStock: number }): Observable<{ insumo: Insumo }> {
    return this.http.post<{ insumo: Insumo }>(`${API_BASE_URL}/insumos`, payload);
  }

  update(id: string, payload: InsumoPayload): Observable<{ insumo: Insumo }> {
    return this.http.put<{ insumo: Insumo }>(`${API_BASE_URL}/insumos/${id}`, payload);
  }
}
