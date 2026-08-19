import { DecimalPipe } from "@angular/common";
import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { FormsModule } from "@angular/forms";
import { InsumosService } from "../../core/services/insumos.service";
import { SuppliersService } from "../../core/services/suppliers.service";
import { ToastService } from "../../core/services/toast.service";
import { Insumo, Supplier } from "../../core/models/catalog.model";

const STOCK_UNITS = ["KG", "G", "L", "ML", "PIEZA"];

@Component({
  selector: "app-insumos",
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DecimalPipe],
  template: `
    <div class="page-header">
      <div>
        <h1>Insumos: Materias primas</h1>
      </div>
      <button class="btn btn-primary" (click)="openCreateModal()">+ Nuevo insumo</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().total }}</span><span>Total de insumos</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().stockValue | number: "1.2-2" }}</span><span>Valor total del stock</span></div>
    </div>

    <div class="filters">
      <input class="search" placeholder="Buscar insumo por nombre..." [(ngModel)]="search" (ngModelChange)="load()" />
      <select [(ngModel)]="supplierFilter" (ngModelChange)="load()">
        <option value="">Todos los proveedores</option>
        @for (s of suppliers(); track s.id) {
          <option [value]="s.id">{{ s.name }}</option>
        }
      </select>
      <select [(ngModel)]="stockFilter" (ngModelChange)="load()">
        <option value="">Todos los estados</option>
        <option value="critico">Crítico</option>
        <option value="suficiente">Suficiente</option>
      </select>
    </div>

    <div class="table-wrap card">
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Unidad</th>
            <th>Costo prom.</th>
            <th>Proveedor</th>
            <th>Stock</th>
            <th>Estado</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (insumo of insumos(); track insumo.id) {
            <tr>
              <td>{{ insumo.name }}</td>
              <td>{{ insumo.unit }}</td>
              <td>{{ insumo.baseCost | number: "1.2-2" }}</td>
              <td>{{ insumo.supplier.name }}</td>
              <td>{{ insumo.currentStock }}</td>
              <td>
                <span class="badge" [class.badge-active]="insumo.stockStatus === 'suficiente'" [class.badge-inactive]="insumo.stockStatus === 'critico'">
                  {{ insumo.stockStatus === "critico" ? "Crítico" : "Suficiente" }}
                </span>
              </td>
              <td><button class="btn btn-secondary" (click)="openEditModal(insumo)">Editar</button></td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty">No hay insumos que coincidan con el filtro.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editingId() ? "Editar insumo" : "Nuevo insumo" }}</h2>

          <div class="field">
            <label for="name">Nombre del insumo</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="unit">Unidad de medida</label>
            <select id="unit" formControlName="unit">
              @for (u of units; track u) { <option [value]="u">{{ u }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="supplierId">Proveedor</label>
            <select id="supplierId" formControlName="supplierId">
              @for (s of suppliers(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="minStock">Stock mínimo</label>
            <input id="minStock" type="number" min="0" step="0.01" formControlName="minStock" />
          </div>
          <div class="field">
            <label for="baseCost">Costo base</label>
            <input id="baseCost" type="number" min="0" step="0.01" formControlName="baseCost" />
          </div>
          @if (!editingId()) {
            <div class="field">
              <label for="initialStock">Stock inicial</label>
              <input id="initialStock" type="number" min="0" step="0.01" formControlName="initialStock" />
            </div>
          }

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="form.invalid || saving()">Guardar insumo</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
      .metrics { display: flex; gap: 1rem; margin-bottom: 1.25rem; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 180px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .filters { display: flex; gap: 0.75rem; margin-bottom: 1rem; flex-wrap: wrap; }
      .search { flex: 1; min-width: 220px; padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      select { padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .table-wrap { padding: 0; overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      th { color: var(--color-gray-dark); font-size: 0.78rem; text-transform: uppercase; }
      .empty { text-align: center; color: var(--color-gray-dark); padding: 1.5rem; }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 420px; max-height: 90vh; overflow-y: auto; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 1rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    `,
  ],
})
export class InsumosComponent {
  private readonly insumosService = inject(InsumosService);
  private readonly suppliersService = inject(SuppliersService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly units = STOCK_UNITS;
  protected readonly insumos = signal<Insumo[]>([]);
  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly metrics = signal({ total: 0, stockValue: 0 });
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editingId = signal<string | null>(null);

  protected search = "";
  protected supplierFilter = "";
  protected stockFilter = "";

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(150)]],
    unit: ["KG", [Validators.required]],
    supplierId: ["", [Validators.required]],
    minStock: [0, [Validators.required, Validators.min(0)]],
    baseCost: [0, [Validators.required, Validators.min(0)]],
    initialStock: [0, [Validators.min(0)]],
  });

  constructor() {
    this.suppliersService.list().subscribe({
      next: (res) => this.suppliers.set(res.suppliers),
      error: () => this.toast.error("No se pudieron cargar los proveedores."),
    });
    this.load();
  }

  load(): void {
    this.insumosService
      .list({ search: this.search || undefined, supplierId: this.supplierFilter || undefined, stockStatus: this.stockFilter || undefined })
      .subscribe({
        next: (res) => {
          this.insumos.set(res.insumos);
          this.metrics.set(res.metrics);
        },
        error: () => this.toast.error("No se pudieron cargar los insumos."),
      });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.reset({ name: "", unit: "KG", supplierId: this.suppliers()[0]?.id ?? "", minStock: 0, baseCost: 0, initialStock: 0 });
    this.modalOpen.set(true);
  }

  openEditModal(insumo: Insumo): void {
    this.editingId.set(insumo.id);
    this.form.reset({
      name: insumo.name,
      unit: insumo.unit,
      supplierId: insumo.supplierId,
      minStock: Number(insumo.minStock),
      baseCost: Number(insumo.baseCost),
      initialStock: 0,
    });
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  save(): void {
    if (this.form.invalid) return;
    this.saving.set(true);
    const { name, unit, supplierId, minStock, baseCost, initialStock } = this.form.getRawValue();
    const id = this.editingId();

    const request = id
      ? this.insumosService.update(id, { name, unit, supplierId, minStock, baseCost })
      : this.insumosService.create({ name, unit, supplierId, minStock, baseCost, initialStock });

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? "Insumo actualizado." : "Insumo creado.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar el insumo.");
      },
    });
  }
}
