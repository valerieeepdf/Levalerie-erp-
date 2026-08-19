import { HttpErrorResponse, HttpInterceptorFn } from "@angular/common/http";
import { inject } from "@angular/core";
import { Router } from "@angular/router";
import { catchError, switchMap, throwError } from "rxjs";
import { API_BASE_URL } from "../config/api.config";
import { AuthService } from "../services/auth.service";

// Adjunta el access token a cada request hacia el backend y, si el backend
// responde 401 (token expirado), intenta refrescar la sesión UNA vez antes
// de redirigir al login. `withCredentials` se agrega solo para nuestras
// propias llamadas (nunca de forma global a cualquier origen).
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  const isApiRequest = req.url.startsWith(API_BASE_URL);
  if (!isApiRequest) {
    return next(req);
  }

  const token = auth.getAccessToken();
  const authReq = req.clone({
    withCredentials: true,
    setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
  });

  return next(authReq).pipe(
    catchError((error: unknown) => {
      const is401 = error instanceof HttpErrorResponse && error.status === 401;
      const isAuthEndpoint = req.url.includes("/users/login") || req.url.includes("/users/refresh");

      if (!is401 || isAuthEndpoint) {
        return throwError(() => error);
      }

      return auth.refresh().pipe(
        switchMap(() => {
          const retryReq = req.clone({
            withCredentials: true,
            setHeaders: { Authorization: `Bearer ${auth.getAccessToken()}` },
          });
          return next(retryReq);
        }),
        catchError((refreshError) => {
          auth.clearSession();
          router.navigate(["/login"]);
          return throwError(() => refreshError);
        }),
      );
    }),
  );
};
