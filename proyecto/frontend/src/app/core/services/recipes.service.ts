import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Recipe } from "../models/catalog.model";

export interface RecipePayload {
  name: string;
  instructions: string;
  productId: string;
  yieldQty: number;
  yieldUnit: string;
  items: { insumoId: string; quantity: number }[];
}

export interface RecipesResponse {
  recipes: Recipe[];
  metrics: { total: number; active: number; availableStock: number };
}

@Injectable({ providedIn: "root" })
export class RecipesService {
  private readonly http = inject(HttpClient);

  list(params?: { search?: string; categoryId?: string; status?: string }): Observable<RecipesResponse> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.categoryId) query.set("categoryId", params.categoryId);
    if (params?.status) query.set("status", params.status);
    const qs = query.toString();
    return this.http.get<RecipesResponse>(`${API_BASE_URL}/recipes${qs ? "?" + qs : ""}`);
  }

  create(payload: RecipePayload): Observable<{ recipe: Recipe }> {
    return this.http.post<{ recipe: Recipe }>(`${API_BASE_URL}/recipes`, payload);
  }

  update(id: string, payload: RecipePayload): Observable<{ recipe: Recipe }> {
    return this.http.put<{ recipe: Recipe }>(`${API_BASE_URL}/recipes/${id}`, payload);
  }

  deactivate(id: string): Observable<{ recipe: Recipe }> {
    return this.http.patch<{ recipe: Recipe }>(`${API_BASE_URL}/recipes/${id}/deactivate`, {});
  }
}
