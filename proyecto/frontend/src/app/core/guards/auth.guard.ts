import { inject } from "@angular/core";
import { CanActivateFn, Router } from "@angular/router";
import { AuthService } from "../services/auth.service";

// SEC11: guard de ruta en Angular — es solo una capa de UX/navegación. La
// autorización real y obligatoria ocurre siempre en el backend (SEC10,
// SEC12); este guard nunca debe considerarse el único control de acceso.
export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (auth.isAuthenticated()) {
    return true;
  }

  router.navigate(["/login"]);
  return false;
};
