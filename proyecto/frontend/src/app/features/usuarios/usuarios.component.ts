import { DatePipe } from "@angular/common";
import { Component, inject, signal } from "@angular/core";
import { AbstractControl, ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { UsersService } from "../../core/services/users.service";
import { ToastService } from "../../core/services/toast.service";
import { AuthService } from "../../core/services/auth.service";
import { ManagedUser, Role } from "../../core/models/user.model";
import { normalizarTelefono, telefonoLegible } from "../../core/utils/telefono";

const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrador",
  INVENTARIO: "Inventario",
  CAJERO: "Cajero",
};

@Component({
  selector: "app-usuarios",
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe],
  template: `
    <div class="page-header">
      <div>
        <h1>Usuarios</h1>
        <p>Gestión de usuarios y roles</p>
      </div>
      <button class="btn btn-primary" (click)="openCreateModal()">+ Nuevo usuario</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().active }} / {{ metrics().total }}</span><span>Usuarios activos</span></div>
      @for (role of roles; track role) {
        <div class="card metric"><span class="metric-value">{{ metrics().byRole[role] ?? 0 }}</span><span>{{ roleLabels[role] }}</span></div>
      }
    </div>

    <div class="table-wrap card">
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Correo</th>
            <th>Celular</th>
            <th>Rol</th>
            <th>Estado</th>
            <th>Alta</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (user of users(); track user.id) {
            <tr>
              <td>{{ user.name }} @if (user.id === currentUserId()) { <small class="you">(tú)</small> }</td>
              <td>{{ user.email }}</td>
              <td>{{ telefono(user.phone) || "—" }}</td>
              <td>{{ roleLabels[user.role] }}</td>
              <td>
                <span class="badge" [class.badge-active]="user.active" [class.badge-inactive]="!user.active">
                  {{ user.active ? "Activo" : "Inactivo" }}
                </span>
                @if (isLocked(user)) { <span class="badge badge-locked">Bloqueado</span> }
              </td>
              <td>{{ user.createdAt | date: "dd/MM/yyyy" }}</td>
              <td class="row-actions">
                <button class="btn btn-secondary" (click)="openEditModal(user)">Editar</button>
                @if (user.id !== currentUserId()) {
                  @if (user.active) {
                    <button class="btn btn-danger" (click)="deactivate(user)">Desactivar</button>
                  } @else {
                    <button class="btn btn-secondary" (click)="activate(user)">Reactivar</button>
                  }
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty">No hay usuarios.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editing() ? "Editar usuario" : "Nuevo usuario" }}</h2>

          <div class="field">
            <label for="name">Nombre</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="email">Correo electrónico</label>
            <input id="email" type="email" formControlName="email" [readonly]="!!editing()" />
            @if (form.controls.email.touched && form.controls.email.invalid) {
              <span class="field-error">Ingresa un correo con formato válido.</span>
            }
          </div>
          <div class="field">
            <label for="phone">Celular (para recuperar la contraseña)</label>
            <input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="55 1234 5678" formControlName="phone" />
            @if (form.controls.phone.touched && form.controls.phone.invalid) {
              <span class="field-error">10 dígitos, o con lada internacional (+52…).</span>
            } @else {
              <span class="field-hint">Opcional. Ahí llega el código por SMS si olvida la contraseña.</span>
            }
          </div>
          <div class="field">
            <label for="role">Rol</label>
            <select id="role" formControlName="role">
              @for (role of roles; track role) { <option [value]="role">{{ roleLabels[role] }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="password">{{ editing() ? "Nueva contraseña (opcional)" : "Contraseña" }}</label>
            <input id="password" type="password" autocomplete="new-password" formControlName="password" />
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <span class="field-error">Mínimo 8 caracteres.</span>
            }
          </div>

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="form.invalid || saving()">Guardar</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
      .page-header p { color: var(--color-gray-dark); margin: 0; }
      .metrics { display: flex; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 150px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .table-wrap { padding: 0; overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      th { color: var(--color-gray-dark); font-size: 0.78rem; text-transform: uppercase; }
      .row-actions { display: flex; gap: 0.4rem; }
      .you { color: var(--color-gray-dark); }
      .field-hint { font-size: 0.75rem; color: var(--color-gray-dark); }
      .badge-locked { background: #fdf3d8; color: var(--color-warning); margin-left: 0.3rem; }
      .empty { text-align: center; color: var(--color-gray-dark); padding: 1.5rem; }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 420px; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 1rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    `,
  ],
})
export class UsuariosComponent {
  private readonly usersService = inject(UsersService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);

  protected readonly roles: Role[] = ["ADMIN", "INVENTARIO", "CAJERO"];
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly users = signal<ManagedUser[]>([]);
  protected readonly metrics = signal<{ total: number; active: number; byRole: Partial<Record<Role, number>> }>({
    total: 0,
    active: 0,
    byRole: {},
  });
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editing = signal<ManagedUser | null>(null);
  protected readonly currentUserId = () => this.auth.user()?.id;

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(150)]],
    email: ["", [Validators.required, Validators.email, Validators.maxLength(200)]],
    role: ["CAJERO" as Role, Validators.required],
    password: ["", [Validators.required, Validators.minLength(8), Validators.maxLength(200)]],
    // Vacío o un número que se pueda llevar a formato internacional.
    phone: ["", (c: AbstractControl) => (c.value === "" || normalizarTelefono(c.value) ? null : { telefono: true })],
  });

  protected readonly telefono = telefonoLegible;

  constructor() {
    this.load();
  }

  protected isLocked(user: ManagedUser): boolean {
    return !!user.lockedUntil && new Date(user.lockedUntil) > new Date();
  }

  private load(): void {
    this.usersService.list().subscribe({
      next: (res) => {
        this.users.set(res.users);
        this.metrics.set(res.metrics);
      },
      error: () => this.toast.error("No se pudieron cargar los usuarios."),
    });
  }

  openCreateModal(): void {
    this.editing.set(null);
    this.form.controls.password.setValidators([Validators.required, Validators.minLength(8), Validators.maxLength(200)]);
    this.form.reset({ name: "", email: "", role: "CAJERO", password: "", phone: "" });
    this.modalOpen.set(true);
  }

  openEditModal(user: ManagedUser): void {
    this.editing.set(user);
    // Al editar la contraseña es opcional (solo si el ADMIN la restablece).
    this.form.controls.password.setValidators([Validators.minLength(8), Validators.maxLength(200)]);
    this.form.reset({ name: user.name, email: user.email, role: user.role, password: "", phone: telefonoLegible(user.phone) });
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    const { name, email, role, password } = this.form.getRawValue();
    const phone = normalizarTelefono(this.form.controls.phone.value);
    const editing = this.editing();

    const request = editing
      ? this.usersService.update(editing.id, { name, role, phone, ...(password ? { password } : {}) })
      : this.usersService.create({ name, email, role, password, ...(phone ? { phone } : {}) });

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(editing ? "Usuario actualizado." : "Usuario creado.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar el usuario.");
      },
    });
  }

  deactivate(user: ManagedUser): void {
    if (!confirm(`¿Desactivar a "${user.name}"? Se cerrarán sus sesiones.`)) return;
    this.usersService.deactivate(user.id).subscribe({
      next: () => {
        this.toast.success("Usuario desactivado.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo desactivar."),
    });
  }

  activate(user: ManagedUser): void {
    this.usersService.activate(user.id).subscribe({
      next: () => {
        this.toast.success("Usuario reactivado.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo reactivar."),
    });
  }
}
