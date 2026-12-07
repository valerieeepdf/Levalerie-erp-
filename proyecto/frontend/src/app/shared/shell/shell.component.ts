import { Component, inject } from "@angular/core";
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { AuthService } from "../../core/services/auth.service";
import { ToastService } from "../../core/services/toast.service";
import { ToastContainerComponent } from "../toast/toast-container.component";

@Component({
  selector: "app-shell",
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ToastContainerComponent],
  template: `
    <div class="shell">
      <aside class="sidebar">
        <img class="brand" src="logo/logo_blanco.png" alt="le valerie" />
        <nav>
          @if (role() === 'ADMIN') {
            <a routerLink="/inicio" routerLinkActive="active">Inicio</a>
          }
          <a routerLink="/categorias" routerLinkActive="active">Categorías</a>
          @if (role() === 'ADMIN' || role() === 'INVENTARIO') {
            <a routerLink="/proveedores" routerLinkActive="active">Proveedores</a>
            <a routerLink="/insumos" routerLinkActive="active">Insumos</a>
          }
          @if (role() === 'ADMIN') {
            <a routerLink="/productos" routerLinkActive="active">Productos</a>
          }
          @if (role() === 'ADMIN' || role() === 'INVENTARIO') {
            <a routerLink="/recetas" routerLinkActive="active">Recetas</a>
            <a routerLink="/compras" routerLinkActive="active">Compras</a>
          }
          @if (role() === 'ADMIN' || role() === 'CAJERO') {
            <a routerLink="/punto-venta" routerLinkActive="active">Punto de venta</a>
            <a routerLink="/historial-ventas" routerLinkActive="active">Historial de ventas</a>
          }
          @if (role() === 'ADMIN') {
            <a routerLink="/usuarios" routerLinkActive="active">Usuarios</a>
          }
        </nav>
        <div class="user-box">
          <div class="user-name">{{ auth.user()?.name }}</div>
          <div class="user-role">{{ role() }}</div>
          <button class="btn btn-secondary" (click)="logout()">Cerrar sesión</button>
        </div>
      </aside>
      <main class="content">
        <router-outlet />
      </main>
    </div>
    <app-toast-container />
  `,
  styles: [
    `
      .shell {
        display: flex;
        min-height: 100vh;
      }
      .sidebar {
        width: 220px;
        background: var(--color-blue-dark);
        color: var(--color-white);
        display: flex;
        flex-direction: column;
        padding: 1.25rem 1rem;
      }
      /* Logotipo en blanco sobre el menú azul. Responsivo: ocupa el ancho del
         menú hasta 170 px y la altura sale de la proporción del logo. */
      .brand {
        display: block;
        width: 100%;
        max-width: 170px;
        height: auto;
        margin-bottom: 2rem;
      }
      nav {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
        flex: 1;
      }
      nav a {
        color: var(--color-white);
        text-decoration: none;
        padding: 0.55rem 0.75rem;
        border-radius: var(--radius-sm);
        font-size: 0.92rem;
      }
      nav a:hover {
        background: rgba(255, 255, 255, 0.12);
      }
      nav a.active {
        background: var(--color-white);
        color: var(--color-blue-dark);
        font-weight: 600;
      }
      .user-box {
        border-top: 1px solid rgba(255, 255, 255, 0.25);
        padding-top: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .user-name {
        font-weight: 600;
        font-size: 0.9rem;
      }
      .user-role {
        font-size: 0.75rem;
        opacity: 0.85;
        margin-bottom: 0.4rem;
      }
      .content {
        flex: 1;
        min-width: 0;
        padding: 2rem;
        overflow-y: auto;
      }
      /* Revisión del proyecto (C3): en pantallas angostas el menú pasa arriba, en una fila desplazable. */
      @media (max-width: 760px) {
        .shell {
          flex-direction: column;
        }
        .sidebar {
          width: auto;
          padding: 0.75rem 1rem;
          gap: 0.6rem;
        }
        .brand {
          margin-bottom: 0;
          /* Arriba en el teléfono: proporcional al ancho de la pantalla. */
          width: clamp(110px, 38vw, 150px);
        }
        nav {
          flex-direction: row;
          overflow-x: auto;
          gap: 0.3rem;
          scrollbar-width: none;
        }
        nav a {
          white-space: nowrap;
          padding: 0.45rem 0.65rem;
        }
        .user-box {
          flex-direction: row;
          align-items: center;
          gap: 0.6rem;
          padding-top: 0.6rem;
        }
        .user-role {
          margin-bottom: 0;
        }
        .user-box .btn {
          margin-left: auto;
          padding: 0.35rem 0.7rem;
        }
        .content {
          padding: 1rem;
        }
      }
    `,
  ],
})
export class ShellComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly role = this.auth.role;

  logout(): void {
    this.auth.logout().subscribe({
      next: () => this.router.navigate(["/login"]),
      error: () => {
        this.toast.error("No se pudo cerrar sesión correctamente.");
        this.router.navigate(["/login"]);
      },
    });
  }
}
