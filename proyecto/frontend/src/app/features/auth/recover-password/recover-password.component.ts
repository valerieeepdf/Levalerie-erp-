import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Component, OnDestroy, inject, signal } from "@angular/core";
import { AbstractControl, ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { Router, RouterLink } from "@angular/router";
import { FirebaseApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  ConfirmationResult,
  RecaptchaVerifier,
  getAuth,
  signInWithPhoneNumber,
  signOut,
} from "firebase/auth";
import { API_BASE_URL } from "../../../core/config/api.config";
import { FIREBASE_CONFIG } from "../../../core/config/firebase.config";
import { normalizarTelefono } from "../../../core/utils/telefono";

type Paso = "telefono" | "codigo" | "listo";

// Recuperar la contraseña con un código por SMS (Firebase Phone Auth):
// 1) se escribe el celular registrado y Firebase manda el SMS;
// 2) se escribe el código y la contraseña nueva; Firebase confirma el código
//    y el backend (POST /users/reset-password-phone) comprueba esa
//    confirmación antes de cambiar la contraseña.
@Component({
  selector: "app-recover-password",
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="login-page">
      <div class="card login-card">
        <img class="brand" src="logo/logo_oscuro.png" alt="le valerie" />
        <h1>Recuperar contraseña</h1>

        @switch (paso()) {
          @case ("telefono") {
            <form [formGroup]="formTelefono" (ngSubmit)="enviarCodigo()">
              <p class="hint">Escribe el celular registrado en tu cuenta y te enviaremos un código por SMS.</p>
              <div class="field">
                <label for="phone">Celular</label>
                <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="55 1234 5678" formControlName="phone" />
                @if (formTelefono.controls.phone.touched && formTelefono.controls.phone.invalid) {
                  <span class="field-error">Escribe 10 dígitos, o con lada internacional (+52…).</span>
                }
              </div>
              @if (error()) { <div class="field-error mensaje">{{ error() }}</div> }
              <button type="submit" class="btn btn-primary" [disabled]="formTelefono.invalid || cargando()">
                {{ cargando() ? "Enviando..." : "Enviar código" }}
              </button>
            </form>
          }
          @case ("codigo") {
            <form [formGroup]="formCodigo" (ngSubmit)="cambiarPassword()">
              <p class="hint">Escribe el código de 6 dígitos que llegó a <strong>{{ telefonoEnviado() }}</strong> y tu nueva contraseña.</p>
              <div class="field">
                <label for="code">Código</label>
                <input id="code" class="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" formControlName="code" />
              </div>
              <div class="field">
                <label for="password">Nueva contraseña</label>
                <input id="password" type="password" autocomplete="new-password" formControlName="password" />
                @if (formCodigo.controls.password.touched && formCodigo.controls.password.invalid) {
                  <span class="field-error">Mínimo 8 caracteres.</span>
                }
              </div>
              <div class="field">
                <label for="password2">Repite la contraseña</label>
                <input id="password2" type="password" autocomplete="new-password" formControlName="password2" />
                @if (formCodigo.controls.password2.touched && formCodigo.errors?.["distintas"]) {
                  <span class="field-error">Las contraseñas no coinciden.</span>
                }
              </div>
              @if (error()) { <div class="field-error mensaje">{{ error() }}</div> }
              <button type="submit" class="btn btn-primary" [disabled]="formCodigo.invalid || cargando()">
                {{ cargando() ? "Guardando..." : "Cambiar contraseña" }}
              </button>
              <button type="button" class="btn-link" (click)="volver()">Usar otro número o pedir un código nuevo</button>
            </form>
          }
          @case ("listo") {
            <div class="confirmation">Listo, tu contraseña se cambió. Ya puedes iniciar sesión con la nueva.</div>
            <button type="button" class="btn btn-primary" (click)="irAlLogin()">Ir al login</button>
          }
        }

        <a class="back-link" routerLink="/login">Volver al login</a>
        <!-- Aquí Firebase monta el reCAPTCHA invisible que evita abusos del SMS. -->
        <div id="recaptcha-recuperar"></div>
      </div>
    </div>
  `,
  styles: [
    `
      .login-page {
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        background: linear-gradient(160deg, var(--color-blue-light), var(--color-gray));
      }
      .login-card {
        width: 100%;
        max-width: 360px;
        display: flex;
        flex-direction: column;
      }
      form {
        display: flex;
        flex-direction: column;
      }
      .brand {
        display: block;
        width: min(200px, 65%);
        height: auto;
        margin: 0 auto 0.5rem;
      }
      h1 {
        text-align: center;
        font-size: 1.1rem;
        color: var(--color-blue-dark);
      }
      .hint {
        text-align: center;
        font-size: 0.85rem;
        color: var(--color-gray-dark);
        margin-bottom: 1.25rem;
      }
      .codigo {
        text-align: center;
        letter-spacing: 0.4em;
        font-size: 1.2rem;
      }
      .mensaje {
        margin: -0.25rem 0 0.75rem;
      }
      .confirmation {
        text-align: center;
        font-size: 0.9rem;
        color: var(--color-success);
        margin: 0.5rem 0 1rem;
      }
      .btn-link {
        margin-top: 0.75rem;
        background: none;
        border: none;
        color: var(--color-blue-dark);
        font-size: 0.8rem;
        text-decoration: underline;
        cursor: pointer;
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
export class RecoverPasswordComponent implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  protected readonly paso = signal<Paso>("telefono");
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly telefonoEnviado = signal("");

  protected readonly formTelefono = this.fb.nonNullable.group({
    phone: ["", [Validators.required, (c: AbstractControl) => (normalizarTelefono(c.value) ? null : { telefono: true })]],
  });

  protected readonly formCodigo = this.fb.nonNullable.group(
    {
      code: ["", [Validators.required, Validators.pattern(/^\d{6}$/)]],
      password: ["", [Validators.required, Validators.minLength(8), Validators.maxLength(200)]],
      password2: ["", Validators.required],
    },
    {
      validators: (g: AbstractControl) =>
        g.get("password")?.value === g.get("password2")?.value ? null : { distintas: true },
    },
  );

  private auth: Auth | null = null;
  private recaptcha: RecaptchaVerifier | null = null;
  private confirmacion: ConfirmationResult | null = null;

  private firebaseAuth(): Auth {
    if (!this.auth) {
      const app: FirebaseApp = getApps()[0] ?? initializeApp(FIREBASE_CONFIG);
      this.auth = getAuth(app);
      this.auth.languageCode = "es"; // el SMS y el reCAPTCHA en español
    }
    return this.auth;
  }

  async enviarCodigo(): Promise<void> {
    const phone = normalizarTelefono(this.formTelefono.controls.phone.value);
    if (!phone) return;
    this.cargando.set(true);
    this.error.set(null);
    try {
      const auth = this.firebaseAuth();
      this.recaptcha ??= new RecaptchaVerifier(auth, "recaptcha-recuperar", { size: "invisible" });
      this.confirmacion = await signInWithPhoneNumber(auth, phone, this.recaptcha);
      this.telefonoEnviado.set(phone);
      this.formCodigo.reset();
      this.paso.set("codigo");
    } catch (e) {
      this.error.set(mensajeFirebase(e));
      // Un reCAPTCHA ya usado no se puede reutilizar: se crea otro al reintentar.
      this.recaptcha?.clear();
      this.recaptcha = null;
    } finally {
      this.cargando.set(false);
    }
  }

  async cambiarPassword(): Promise<void> {
    if (!this.confirmacion || this.formCodigo.invalid) return;
    const { code, password } = this.formCodigo.getRawValue();
    this.cargando.set(true);
    this.error.set(null);
    try {
      const credencial = await this.confirmacion.confirm(code);
      const idToken = await credencial.user.getIdToken();
      await new Promise<void>((resolve, reject) =>
        this.http
          .post(`${API_BASE_URL}/users/reset-password-phone`, { idToken, newPassword: password })
          .subscribe({ next: () => resolve(), error: reject }),
      );
      this.paso.set("listo");
    } catch (e) {
      this.error.set(e instanceof HttpErrorResponse ? (e.error?.message ?? "No se pudo cambiar la contraseña.") : mensajeFirebase(e));
    } finally {
      // La sesión de Firebase solo servía para demostrar el número.
      if (this.auth?.currentUser) await signOut(this.auth).catch(() => undefined);
      this.cargando.set(false);
    }
  }

  volver(): void {
    this.confirmacion = null;
    this.error.set(null);
    this.paso.set("telefono");
  }

  irAlLogin(): void {
    void this.router.navigateByUrl("/login");
  }

  ngOnDestroy(): void {
    this.recaptcha?.clear();
  }
}

/** Traduce los errores de Firebase más comunes a un mensaje claro. */
function mensajeFirebase(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  switch (code) {
    case "auth/invalid-verification-code":
      return "El código no es correcto. Revísalo e inténtalo de nuevo.";
    case "auth/code-expired":
      return "El código expiró. Pide uno nuevo.";
    case "auth/invalid-phone-number":
      return "El número no es válido.";
    case "auth/too-many-requests":
      return "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
    case "auth/quota-exceeded":
      return "Se alcanzó el límite de SMS por hoy. Inténtalo más tarde.";
    case "auth/operation-not-allowed":
      return "El inicio con teléfono no está activado en Firebase.";
    case "auth/billing-not-enabled":
      return "Firebase necesita el plan Blaze para enviar SMS reales.";
    case "auth/network-request-failed":
      return "Sin conexión. Revisa tu internet.";
    default:
      return "No se pudo completar. Inténtalo de nuevo.";
  }
}
