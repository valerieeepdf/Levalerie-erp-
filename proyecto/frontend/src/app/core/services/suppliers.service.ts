import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Supplier } from "../models/catalog.model";

export interface SupplierPayload {
  name: string;
  contact: string;
  email: string;
  phone: string;
}

export interface SuppliersResponse {
  suppliers: Supplier[];
  metrics: { total: number; active: number };
}

@Injectable({ providedIn: "root" })
export class SuppliersService {
  private readonly http = inject(HttpClient);

  list(includeInactive = false): Observable<SuppliersResponse> {
    const url = includeInactive
      ? `${API_BASE_URL}/suppliers?includeInactive=true`
      : `${API_BASE_URL}/suppliers`;
    return this.http.get<SuppliersResponse>(url);
  }

  create(payload: SupplierPayload): Observable<{ supplier: Supplier }> {
    return this.http.post<{ supplier: Supplier }>(`${API_BASE_URL}/suppliers`, payload);
  }

  update(id: string, payload: SupplierPayload): Observable<{ supplier: Supplier }> {
    return this.http.put<{ supplier: Supplier }>(`${API_BASE_URL}/suppliers/${id}`, payload);
  }

  deactivate(id: string): Observable<{ supplier: Supplier }> {
    return this.http.patch<{ supplier: Supplier }>(`${API_BASE_URL}/suppliers/${id}/deactivate`, {});
  }
}
