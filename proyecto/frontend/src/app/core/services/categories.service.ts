import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Category } from "../models/catalog.model";

@Injectable({ providedIn: "root" })
export class CategoriesService {
  private readonly http = inject(HttpClient);

  list(includeInactive = false): Observable<{ categories: Category[] }> {
    const url = includeInactive
      ? `${API_BASE_URL}/categories?includeInactive=true`
      : `${API_BASE_URL}/categories`;
    return this.http.get<{ categories: Category[] }>(url);
  }

  create(payload: { name: string; description: string }): Observable<{ category: Category }> {
    return this.http.post<{ category: Category }>(`${API_BASE_URL}/categories`, payload);
  }

  update(id: string, payload: { name: string; description: string }): Observable<{ category: Category }> {
    return this.http.put<{ category: Category }>(`${API_BASE_URL}/categories/${id}`, payload);
  }

  deactivate(id: string): Observable<{ category: Category }> {
    return this.http.patch<{ category: Category }>(`${API_BASE_URL}/categories/${id}/deactivate`, {});
  }
}
