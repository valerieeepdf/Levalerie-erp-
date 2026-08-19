import { HttpClient } from "@angular/common/http";
import { Injectable, computed, signal } from "@angular/core";
import { Observable, tap } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { AuthUser, Role } from "../models/user.model";

interface LoginResponse {
  accessToken: string;
  user: AuthUser;
}

// El access token se guarda solo en memoria (nunca en localStorage) para
// reducir la superficie de robo vía XSS; el refresh token vive en una cookie
// httpOnly que el navegador maneja automáticamente (ver backend SEC1).
@Injectable({ providedIn: "root" })
export class AuthService {
  private readonly accessToken = signal<string | null>(null);
  private readonly currentUser = signal<AuthUser | null>(null);

  readonly user = this.currentUser.asReadonly();
  readonly isAuthenticated = computed(() => this.currentUser() !== null);
  readonly role = computed<Role | null>(() => this.currentUser()?.role ?? null);

  constructor(private readonly http: HttpClient) {}

  getAccessToken(): string | null {
    return this.accessToken();
  }

  login(email: string, password: string): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(
        `${API_BASE_URL}/users/login`,
        { email, password },
        { withCredentials: true },
      )
      .pipe(
        tap((res) => {
          this.accessToken.set(res.accessToken);
          this.currentUser.set(res.user);
        }),
      );
  }

  refresh(): Observable<LoginResponse> {
    return this.http
      .post<LoginResponse>(`${API_BASE_URL}/users/refresh`, {}, { withCredentials: true })
      .pipe(
        tap((res) => {
          this.accessToken.set(res.accessToken);
          this.currentUser.set(res.user);
        }),
      );
  }

  logout(): Observable<{ ok: boolean }> {
    return this.http
      .post<{ ok: boolean }>(`${API_BASE_URL}/users/logout`, {}, { withCredentials: true })
      .pipe(
        tap(() => {
          this.accessToken.set(null);
          this.currentUser.set(null);
        }),
      );
  }

  clearSession(): void {
    this.accessToken.set(null);
    this.currentUser.set(null);
  }
}
