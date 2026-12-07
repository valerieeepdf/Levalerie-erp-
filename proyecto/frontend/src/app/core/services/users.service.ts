import { HttpClient } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";
import { Observable } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { ManagedUser, Role } from "../models/user.model";

export interface UsersResponse {
  users: ManagedUser[];
  metrics: { total: number; active: number; byRole: Record<Role, number> };
}

@Injectable({ providedIn: "root" })
export class UsersService {
  private readonly http = inject(HttpClient);

  list(): Observable<UsersResponse> {
    return this.http.get<UsersResponse>(`${API_BASE_URL}/users`);
  }

  create(payload: { name: string; email: string; password: string; role: Role; phone?: string }): Observable<{ user: ManagedUser }> {
    return this.http.post<{ user: ManagedUser }>(`${API_BASE_URL}/users`, payload);
  }

  update(id: string, payload: { name: string; role: Role; password?: string; phone: string | null }): Observable<{ user: ManagedUser }> {
    return this.http.put<{ user: ManagedUser }>(`${API_BASE_URL}/users/${id}`, payload);
  }

  deactivate(id: string): Observable<{ user: ManagedUser }> {
    return this.http.patch<{ user: ManagedUser }>(`${API_BASE_URL}/users/${id}/deactivate`, {});
  }

  activate(id: string): Observable<{ user: ManagedUser }> {
    return this.http.patch<{ user: ManagedUser }>(`${API_BASE_URL}/users/${id}/activate`, {});
  }
}
