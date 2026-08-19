import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { SaleTicket } from "../models/catalog.model";

@Injectable({ providedIn: "root" })
export class SalesService {
  private readonly http = inject(HttpClient);

  checkout(items: { productId: string; quantity: number }[]): Observable<{ sale: SaleTicket }> {
    return this.http.post<{ sale: SaleTicket }>(`${API_BASE_URL}/sales`, { items });
  }
}
