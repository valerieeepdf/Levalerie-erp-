import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Product } from "../models/catalog.model";

export interface ProductPayload {
  name: string;
  description: string;
  type: string;
  categoryId: string;
  imageUrl?: string;
  unit: string;
  price: number;
}

@Injectable({ providedIn: "root" })
export class ProductsService {
  private readonly http = inject(HttpClient);

  list(params?: { search?: string; categoryId?: string; status?: string }) {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.categoryId) query.set("categoryId", params.categoryId);
    if (params?.status) query.set("status", params.status);
    const qs = query.toString();
    return this.http.get<{
      products: Product[];
      metrics: { total: number; active: number; lowStock: number };
    }>(`${API_BASE_URL}/products${qs ? "?" + qs : ""}`);
  }

  create(payload: ProductPayload & { initialStock: number }): Observable<{ product: Product }> {
    return this.http.post<{ product: Product }>(`${API_BASE_URL}/products`, payload);
  }

  update(id: string, payload: ProductPayload): Observable<{ product: Product }> {
    return this.http.put<{ product: Product }>(`${API_BASE_URL}/products/${id}`, payload);
  }

  deactivate(id: string): Observable<{ product: Product }> {
    return this.http.patch<{ product: Product }>(`${API_BASE_URL}/products/${id}/deactivate`, {});
  }

  uploadImage(file: File): Observable<{ imageUrl: string }> {
    const formData = new FormData();
    formData.append("file", file);
    return this.http.post<{ imageUrl: string }>(`${API_BASE_URL}/uploads/product-image`, formData);
  }
}
