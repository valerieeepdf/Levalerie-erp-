import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { SuppliersService } from "../../core/services/suppliers.service";
import { ToastService } from "../../core/services/toast.service";
import { AuthService } from "../../core/services/auth.service";
import { Supplier } from "../../core/models/catalog.model";

// Mismos patrones que valida el backend (suppliers.routes.ts); el backend
// sigue siendo la validación autoritativa.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?\d{7,15}$/;

@Component({
  selector: "app-proveedores",
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1>Proveedores</h1>
        <p>Gestión de proveedores</p>
      </div>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().total }}</span><span>Total de proveedores</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().active }}</span><span>Proveedores activos</span></div>
      @if (isAdmin()) {
        <button class="card metric metric-action" (click)="openCreateModal()">
          <span class="metric-value">+</span><span>Nuevo proveedor</span>
        </button>
      }
    </div>

    <div class="grid">
      @for (supplier of suppliers(); track supplier.id) {
        <div class="card sup-card">
          <div class="sup-header">
            <h3>{{ supplier.name }}</h3>
            <span class="badge" [class.badge-active]="supplier.active" [class.badge-inactive]="!supplier.active">
              {{ supplier.active ? "Activo" : "Inactivo" }}
            </span>
          </div>
          <div class="info">
            <span><strong>Contacto:</strong> {{ supplier.contact }}</span>
            <span><strong>Teléfono:</strong> {{ supplier.phone }}</span>
            <span><strong>Correo:</strong> {{ supplier.email }}</span>
          </div>
          @if (isAdmin()) {
            <div class="actions">
              <button class="btn btn-secondary" (click)="openEditModal(supplier)">Editar</button>
              @if (supplier.active) {
                <button class="btn btn-danger" (click)="deactivate(supplier)">Desactivar</button>
              }
            </div>
          }
        </div>
      } @empty {
        <p class="empty">No hay proveedores registrados todavía.</p>
      }
    </div>

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editingId() ? "Editar proveedor" : "Nuevo proveedor" }}</h2>

          <div class="field">
            <label for="name">Nombre de la empresa</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="contact">Nombre del contacto</label>
            <input id="contact" formControlName="contact" />
          </div>
          <div class="field">
            <label for="email">Correo electrónico</label>
            <input id="email" type="email" formControlName="email" />
            @if (form.controls.email.touched && form.controls.email.invalid) {
              <span class="field-error">Ingresa un correo con formato válido.</span>
            }
          </div>
          <div class="field">
            <label for="phone">Teléfono de la empresa</label>
            <input id="phone" inputmode="tel" formControlName="phone" placeholder="4421234567" />
            @if (form.controls.phone.touched && form.controls.phone.invalid) {
              <span class="field-error">Solo números (7 a 15 dígitos, "+" opcional al inicio).</span>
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
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 180px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .metric-action { cursor: pointer; border: 1px dashed var(--color-blue); text-align: left; font: inherit; }
      .metric-action:hover { background: var(--color-blue-light); }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 1rem; }
      .sup-card { display: flex; flex-direction: column; gap: 0.5rem; }
      .sup-header { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; }
      .sup-header h3 { font-size: 1rem; }
      .info { display: flex; flex-direction: column; gap: 0.2rem; font-size: 0.88rem; color: var(--color-gray-dark); flex: 1; word-break: break-word; }
      .actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
      .empty { color: var(--color-gray-dark); }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 440px; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 1rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    `,
  ],
})
export class ProveedoresComponent {
  private readonly suppliersService = inject(SuppliersService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);

  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly metrics = signal({ total: 0, active: 0 });
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly isAdmin = () => this.auth.role() === "ADMIN";

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(150)]],
    contact: ["", [Validators.required, Validators.maxLength(150)]],
    email: ["", [Validators.required, Validators.maxLength(200), Validators.pattern(EMAIL_PATTERN)]],
    phone: ["", [Validators.required, Validators.pattern(PHONE_PATTERN)]],
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.suppliersService.list(true).subscribe({
      next: (res) => {
        this.suppliers.set(res.suppliers);
        this.metrics.set(res.metrics);
      },
      error: () => this.toast.error("No se pudieron cargar los proveedores."),
    });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.reset({ name: "", contact: "", email: "", phone: "" });
    this.modalOpen.set(true);
  }

  openEditModal(supplier: Supplier): void {
    this.editingId.set(supplier.id);
    this.form.reset({
      name: supplier.name,
      contact: supplier.contact,
      email: supplier.email,
      phone: supplier.phone,
    });
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    const payload = this.form.getRawValue();
    const id = this.editingId();

    const request = id ? this.suppliersService.update(id, payload) : this.suppliersService.create(payload);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? "Proveedor actualizado." : "Proveedor creado.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar el proveedor.");
      },
    });
  }

  deactivate(supplier: Supplier): void {
    if (!confirm(`¿Desactivar al proveedor "${supplier.name}"?`)) return;
    this.suppliersService.deactivate(supplier.id).subscribe({
      next: () => {
        this.toast.success("Proveedor desactivado.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo desactivar."),
    });
  }
}
