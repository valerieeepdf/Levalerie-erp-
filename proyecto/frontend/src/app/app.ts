import { Component, DestroyRef, inject, signal } from "@angular/core";
import { RouterOutlet } from "@angular/router";

@Component({
  selector: "app-root",
  imports: [RouterOutlet],
  template: `
    @if (sinConexion()) {
      <div class="aviso-sin-conexion" role="status" aria-live="polite">
        Sin conexión: la app se abrió desde la copia guardada. Los cambios no se enviarán hasta que vuelva la red.
      </div>
    }
    <router-outlet />
  `,
  styles: `
    .aviso-sin-conexion {
      position: sticky;
      top: 0;
      z-index: 1000;
      padding: 8px 16px;
      background: var(--color-danger, #c0392b);
      color: #fff;
      font-size: 14px;
      text-align: center;
    }
  `,
})
export class App {
  /** Revisión del proyecto (C4, PWA): avisa cuando el navegador pierde la red. */
  protected readonly sinConexion = signal(!navigator.onLine);

  constructor() {
    const actualizar = () => this.sinConexion.set(!navigator.onLine);
    window.addEventListener("online", actualizar);
    window.addEventListener("offline", actualizar);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener("online", actualizar);
      window.removeEventListener("offline", actualizar);
    });
  }
}
