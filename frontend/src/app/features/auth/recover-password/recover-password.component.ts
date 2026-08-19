import { HttpClient } from "@angular/common/http";
import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { RouterLink } from "@angular/router";
import { API_BASE_URL } from "../../../core/config/api.config";

@Component({
  selector: "app-recover-password",
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="login-page">
      <form class="card login-card" [formGroup]="form" (ngSubmit)="submit()">
        <h1>Recuperar contraseña</h1>
        <p class="hint">Ingresa tu email y, si existe una cuenta asociada, te enviaremos instrucciones.</p>

        <div class="field">
          <label for="email">Email</label>
          <input id="email" type="email" formControlName="email" autocomplete="username" />
        </div>

        @if (sent()) {
          <div class="confirmation">{{ resultMessage() }}</div>
        }

        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || loading()">
          {{ loading() ? "Enviando..." : "Enviar instrucciones" }}
        </button>

        <a class="back-link" routerLink="/login">Volver al login</a>
      </form>
    </div>
  `,
  styles: [
    `
      .login-page {
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: linear-gradient(160deg, var(--color-blue-light), var(--color-gray));
      }
      .login-card {
        width: 100%;
        max-width: 360px;
      }
      h1 {
        font-size: 1.1rem;
        color: var(--color-blue-dark);
      }
      .hint {
        font-size: 0.85rem;
        color: var(--color-gray-dark);
        margin-bottom: 1.25rem;
      }
      .confirmation {
        font-size: 0.85rem;
        color: var(--color-success);
        margin-bottom: 1rem;
      }
      .back-link {
        display: block;
        margin-top: 1rem;
        text-align: center;
        font-size: 0.85rem;
      }
    `,
  ],
})
export class RecoverPasswordComponent {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);

  protected readonly loading = signal(false);
  protected readonly sent = signal(false);
  protected readonly resultMessage = signal("");

  protected readonly form = this.fb.nonNullable.group({
    email: ["", [Validators.required, Validators.email]],
  });

  submit(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    const { email } = this.form.getRawValue();

    this.http.post<{ message: string }>(`${API_BASE_URL}/users/recover-password`, { email }).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.sent.set(true);
        this.resultMessage.set(res.message);
      },
      error: () => {
        this.loading.set(false);
        this.sent.set(true);
        // Mismo mensaje genérico ante error inesperado: no revela si el
        // email existe (coherente con el backend).
        this.resultMessage.set("Si el correo existe, se enviaron instrucciones de recuperación.");
      },
    });
  }
}
