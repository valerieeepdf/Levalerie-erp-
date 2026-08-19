import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthService } from "../services/auth.service";
import { Role } from "../models/user.model";

// Uso: { path: '...', canActivate: [roleGuard(['ADMIN'])] }
// Igual que authGuard, es solo UX; el backend valida el rol de forma
// independiente en cada endpoint (SEC10).
export function roleGuard(allowedRoles: Role[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    const role = auth.role();
    if (role && allowedRoles.includes(role)) {
      return true;
    }

    router.navigate(["/"]);
    return false;
  };
}
