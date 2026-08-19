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
        <div class="brand">le valerie<span>✦</span></div>
        <nav>
          <a routerLink="/categorias" routerLinkActive="active">Categorías</a>
          @if (role() === 'ADMIN' || role() === 'INVENTARIO') {
            <a routerLink="/insumos" routerLinkActive="active">Insumos</a>
          }
          @if (role() === 'ADMIN') {
            <a routerLink="/productos" routerLinkActive="active">Productos</a>
          }
          @if (role() === 'ADMIN' || role() === 'CAJERO') {
            <a routerLink="/punto-venta" routerLinkActive="active">Punto de venta</a>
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
      .brand {
        font-size: 1.4rem;
        font-weight: 700;
        margin-bottom: 2rem;
      }
      .brand span {
        color: #ffb199;
        margin-left: 0.15rem;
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
        padding: 2rem;
        overflow-y: auto;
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
