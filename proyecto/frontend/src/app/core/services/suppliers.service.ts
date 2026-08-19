import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { Supplier } from "../models/catalog.model";

@Injectable({ providedIn: "root" })
export class SuppliersService {
  private readonly http = inject(HttpClient);

  list(): Observable<{ suppliers: Supplier[] }> {
    return this.http.get<{ suppliers: Supplier[] }>(`${API_BASE_URL}/suppliers`);
  }
}
