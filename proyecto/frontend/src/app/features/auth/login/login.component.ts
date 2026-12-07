import { HttpErrorResponse } from "@angular/common/http";
import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { AuthService } from "../../../core/services/auth.service";

// RF1-RF6 (ver docs/Levalerie_Requerimientos_ERP.pdf, vista Login).
@Component({
  selector: "app-login",
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="login-page">
      <form class="card login-card" [formGroup]="form" (ngSubmit)="submit()">
        <img class="brand" src="logo/logo_oscuro.png" alt="le valerie" />
        <h1>Bienvenido de nuevo</h1>

        <div class="field">
          <label for="email">Email</label>
          <input id="email" type="email" formControlName="email" autocomplete="username" />
          @if (form.controls.email.touched && form.controls.email.invalid) {
            <span class="field-error">Ingresa un email válido.</span>
          }
        </div>

        <div class="field">
          <label for="password">Contraseña</label>
          <input id="password" type="password" formControlName="password" autocomplete="current-password" />
          @if (form.controls.password.touched && form.controls.password.invalid) {
            <span class="field-error">Mínimo 8 caracteres.</span>
          }
        </div>

        @if (errorMessage()) {
          <div class="field-error login-error">{{ errorMessage() }}</div>
        }

        <button type="submit" class="btn btn-primary" [disabled]="form.invalid || loading()">
          {{ loading() ? "Ingresando..." : "Login" }}
        </button>

        <a class="forgot-link" routerLink="/recuperar-password">¿Olvidaste tu contraseña?</a>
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
        display: flex;
        flex-direction: column;
      }
      /* Logotipo café sobre la tarjeta blanca. Responsivo: 75 % del ancho de
         la tarjeta, hasta 240 px; la altura sale de la proporción del logo. */
      .brand {
        display: block;
        width: min(240px, 75%);
        height: auto;
        margin: 0 auto 0.75rem;
      }
      h1 {
        text-align: center;
        font-size: 1.1rem;
        color: var(--color-gray-dark);
        font-weight: 500;
        margin-bottom: 1.5rem;
      }
      .login-error {
        margin: -0.25rem 0 0.75rem;
      }
      .forgot-link {
        margin-top: 1rem;
        text-align: center;
        font-size: 0.85rem;
      }
    `,
  ],
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    email: ["", [Validators.required, Validators.email]],
    password: ["", [Validators.required, Validators.minLength(8)]],
  });

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    const { email, password } = this.form.getRawValue();

    this.auth.login(email, password).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(["/"]);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        // Mensaje genérico (RF5): no se distingue si fue el email o la
        // contraseña, ni si la cuenta existe.
        this.errorMessage.set(err.error?.message ?? "No se pudo iniciar sesión.");
      },
    });
  }
}
