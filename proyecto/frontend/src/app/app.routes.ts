import { Routes } from "@angular/router";
import { authGuard } from "./core/guards/auth.guard";
import { roleGuard } from "./core/guards/role.guard";

export const routes: Routes = [
  {
    path: "login",
    loadComponent: () => import("./features/auth/login/login.component").then((m) => m.LoginComponent),
  },
  {
    path: "recuperar-password",
    loadComponent: () =>
      import("./features/auth/recover-password/recover-password.component").then(
        (m) => m.RecoverPasswordComponent,
      ),
  },
  {
    path: "",
    loadComponent: () => import("./shared/shell/shell.component").then((m) => m.ShellComponent),
    canActivate: [authGuard],
    children: [
      { path: "", redirectTo: "categorias", pathMatch: "full" },
      {
        path: "inicio",
        canActivate: [roleGuard(["ADMIN"])],
        loadComponent: () => import("./features/inicio/inicio.component").then((m) => m.InicioComponent),
      },
      {
        path: "usuarios",
        canActivate: [roleGuard(["ADMIN"])],
        loadComponent: () => import("./features/usuarios/usuarios.component").then((m) => m.UsuariosComponent),
      },
      {
        path: "categorias",
        loadComponent: () =>
          import("./features/categorias/categorias.component").then((m) => m.CategoriasComponent),
      },
      {
        path: "proveedores",
        canActivate: [roleGuard(["ADMIN", "INVENTARIO"])],
        loadComponent: () =>
          import("./features/proveedores/proveedores.component").then((m) => m.ProveedoresComponent),
      },
      {
        path: "insumos",
        canActivate: [roleGuard(["ADMIN", "INVENTARIO"])],
        loadComponent: () => import("./features/insumos/insumos.component").then((m) => m.InsumosComponent),
      },
      {
        path: "productos",
        canActivate: [roleGuard(["ADMIN"])],
        loadComponent: () =>
          import("./features/productos/productos.component").then((m) => m.ProductosComponent),
      },
      {
        path: "recetas",
        canActivate: [roleGuard(["ADMIN", "INVENTARIO"])],
        loadComponent: () => import("./features/recetas/recetas.component").then((m) => m.RecetasComponent),
      },
      {
        path: "compras",
        canActivate: [roleGuard(["ADMIN", "INVENTARIO"])],
        loadComponent: () => import("./features/compras/compras.component").then((m) => m.ComprasComponent),
      },
      {
        path: "punto-venta",
        canActivate: [roleGuard(["ADMIN", "CAJERO"])],
        loadComponent: () =>
          import("./features/punto-venta/punto-venta.component").then((m) => m.PuntoVentaComponent),
      },
      {
        path: "historial-ventas",
        canActivate: [roleGuard(["ADMIN", "CAJERO"])],
        loadComponent: () =>
          import("./features/historial-ventas/historial-ventas.component").then((m) => m.HistorialVentasComponent),
      },
    ],
  },
  { path: "**", redirectTo: "" },
];
