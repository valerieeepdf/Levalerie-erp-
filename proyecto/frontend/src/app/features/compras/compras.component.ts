import { DatePipe, DecimalPipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, FormsModule, Validators } from "@angular/forms";
import { PurchasesService } from "../../core/services/purchases.service";
import { SuppliersService } from "../../core/services/suppliers.service";
import { InsumosService } from "../../core/services/insumos.service";
import { ToastService } from "../../core/services/toast.service";
import { Insumo, Purchase, Supplier } from "../../core/models/catalog.model";

interface DraftItem {
  insumo: Insumo;
  quantity: number;
  unitCost: number;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

@Component({
  selector: "app-compras",
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DecimalPipe, DatePipe],
  template: `
    <div class="page-header">
      <div>
        <h1>Compras</h1>
      </div>
      <button class="btn btn-primary" (click)="openCreateModal()">+ Nueva compra</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().monthlyTotal | number: "1.2-2" }}</span><span>Total del mes</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().pending }}</span><span>Compras pendientes de recibir</span></div>
    </div>

    <div class="filters">
      <select [(ngModel)]="supplierFilter" (ngModelChange)="load()">
        <option value="">Todos los proveedores</option>
        @for (s of suppliers(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
      </select>
      <select [(ngModel)]="statusFilter" (ngModelChange)="load()">
        <option value="">Todos los estados</option>
        <option value="PENDIENTE">Pendientes</option>
        <option value="RECIBIDA">Recibidas</option>
      </select>
    </div>

    <div class="table-wrap card">
      <table>
        <thead>
          <tr>
            <th>Folio</th>
            <th>Fecha</th>
            <th>Proveedor</th>
            <th>Almacén</th>
            <th>Total</th>
            <th>Estado</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (purchase of purchases(); track purchase.id) {
            <tr>
              <td>#{{ purchase.folio }}</td>
              <td>{{ purchase.purchaseDate | date: "dd/MM/yyyy" : "UTC" }}</td>
              <td>{{ purchase.supplier.name }}</td>
              <td>{{ purchase.warehouse }}</td>
              <td>{{ +purchase.total | number: "1.2-2" }}</td>
              <td>
                <span class="badge" [class.badge-active]="purchase.status === 'RECIBIDA'" [class.badge-pending]="purchase.status === 'PENDIENTE'">
                  {{ purchase.status === "RECIBIDA" ? "Recibida" : "Pendiente" }}
                </span>
              </td>
              <td class="row-actions">
                <button class="btn btn-secondary" (click)="viewing.set(purchase)">Ver detalles</button>
                @if (purchase.status === "PENDIENTE") {
                  <button class="btn btn-primary" (click)="receive(purchase)">Marcar recibida</button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="7" class="empty">No hay compras registradas.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (viewing(); as purchase) {
      <div class="modal-backdrop" (click)="viewing.set(null)">
        <div class="card modal" (click)="$event.stopPropagation()">
          <h2>Compra #{{ purchase.folio }}</h2>
          <p class="sub">
            {{ purchase.supplier.name }} · {{ purchase.purchaseDate | date: "dd/MM/yyyy" : "UTC" }} · {{ purchase.warehouse }}<br />
            Registrada por {{ purchase.createdBy.name }} ·
            {{ purchase.status === "RECIBIDA" ? "Recibida el " + (purchase.receivedAt | date: "dd/MM/yyyy HH:mm") : "Pendiente de recibir" }}
          </p>
          <table class="mini">
            <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo unit.</th><th>Subtotal</th></tr></thead>
            <tbody>
              @for (item of purchase.items; track item.id) {
                <tr>
                  <td>{{ item.insumo.name }}</td>
                  <td>{{ +item.quantity | number: "1.0-3" }} {{ item.insumo.unit }}</td>
                  <td>{{ +item.unitCost | number: "1.2-2" }}</td>
                  <td>{{ +item.quantity * +item.unitCost | number: "1.2-2" }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="totals">Total: <strong>{{ +purchase.total | number: "1.2-2" }}</strong></p>
          @if (purchase.notes) {
            <h3>Notas</h3>
            <p class="notes">{{ purchase.notes }}</p>
          }
          <div class="modal-actions">
            <button class="btn btn-secondary" (click)="viewing.set(null)">Cerrar</button>
          </div>
        </div>
      </div>
    }

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal wide" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>Nueva compra</h2>

          <div class="row">
            <div class="field">
              <label for="supplierId">Proveedor</label>
              <select id="supplierId" formControlName="supplierId">
                @for (s of suppliers(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="purchaseDate">Fecha de compra</label>
              <input id="purchaseDate" type="date" formControlName="purchaseDate" />
            </div>
          </div>
          <div class="field">
            <label for="warehouse">Almacén</label>
            <input id="warehouse" formControlName="warehouse" />
          </div>

          <div class="ingredients">
            <label for="insumoSearch">Detalle de insumos</label>
            <input id="insumoSearch" class="search" placeholder="Escribe para buscar un insumo..." [ngModel]="insumoQuery()" (ngModelChange)="insumoQuery.set($event)" [ngModelOptions]="{ standalone: true }" autocomplete="off" />
            @if (suggestions().length) {
              <ul class="suggestions">
                @for (insumo of suggestions(); track insumo.id) {
                  <li><button type="button" (click)="addItem(insumo)">{{ insumo.name }} <small>({{ insumo.unit }})</small></button></li>
                }
              </ul>
            }

            <table class="mini">
              <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo unit.</th><th>Subtotal</th><th></th></tr></thead>
              <tbody>
                @for (item of items(); track item.insumo.id; let i = $index) {
                  <tr>
                    <td>{{ item.insumo.name }}</td>
                    <td class="num">
                      <input type="number" min="0" step="0.001" [ngModel]="item.quantity" (ngModelChange)="updateItem(i, 'quantity', $event)" [ngModelOptions]="{ standalone: true }" />
                      {{ item.insumo.unit }}
                    </td>
                    <td class="num">
                      <input type="number" min="0" step="0.01" [ngModel]="item.unitCost" (ngModelChange)="updateItem(i, 'unitCost', $event)" [ngModelOptions]="{ standalone: true }" />
                    </td>
                    <td>{{ item.quantity * item.unitCost | number: "1.2-2" }}</td>
                    <td><button type="button" class="btn btn-danger" (click)="removeItem(i)">Quitar</button></td>
                  </tr>
                } @empty {
                  <tr><td colspan="5" class="empty">Agrega al menos un insumo.</td></tr>
                }
              </tbody>
            </table>
            <p class="totals">Total de la compra: <strong>{{ draftTotal() | number: "1.2-2" }}</strong></p>
          </div>

          <div class="field">
            <label for="notes">Notas</label>
            <textarea id="notes" rows="3" formControlName="notes"></textarea>
          </div>
          <label class="check">
            <input type="checkbox" formControlName="received" />
            La mercancía ya se recibió (actualizar stock de insumos ahora)
          </label>

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="form.invalid || !itemsValid() || saving()">Guardar compra</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
      .metrics { display: flex; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 180px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .filters { display: flex; gap: 0.75rem; margin-bottom: 1rem; flex-wrap: wrap; }
      select, .search { padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .table-wrap { padding: 0; overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      th { color: var(--color-gray-dark); font-size: 0.78rem; text-transform: uppercase; }
      .row-actions { display: flex; gap: 0.4rem; }
      .badge-pending { background: #fdf3d8; color: var(--color-warning); }
      .empty { text-align: center; color: var(--color-gray-dark); padding: 1.5rem; }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 560px; max-height: 90vh; overflow-y: auto; }
      .modal.wide { max-width: 680px; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 0.75rem; }
      .modal h3 { font-size: 0.95rem; margin: 1rem 0 0.4rem; }
      .sub { color: var(--color-gray-dark); margin: 0 0 0.75rem; font-size: 0.9rem; }
      .notes { white-space: pre-wrap; margin: 0; }
      .row { display: flex; gap: 0.75rem; }
      .row .field { flex: 1; }
      .ingredients { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 1rem; }
      .ingredients > label { font-weight: 600; font-size: 0.88rem; }
      .suggestions { list-style: none; margin: 0; padding: 0; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); max-height: 160px; overflow-y: auto; }
      .suggestions button { width: 100%; text-align: left; background: none; border: none; padding: 0.5rem 0.7rem; cursor: pointer; font: inherit; }
      .suggestions button:hover { background: var(--color-blue-light); }
      .mini th, .mini td { padding: 0.45rem 0.6rem; }
      .num input { width: 90px; padding: 0.35rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .totals { margin: 0.5rem 0 0; font-size: 0.9rem; }
      .check { display: flex; gap: 0.5rem; align-items: center; font-size: 0.88rem; margin-bottom: 0.5rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    `,
  ],
})
export class ComprasComponent {
  private readonly purchasesService = inject(PurchasesService);
  private readonly suppliersService = inject(SuppliersService);
  private readonly insumosService = inject(InsumosService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly purchases = signal<Purchase[]>([]);
  protected readonly metrics = signal({ monthlyTotal: 0, pending: 0 });
  protected readonly suppliers = signal<Supplier[]>([]);
  protected readonly insumos = signal<Insumo[]>([]);
  protected readonly viewing = signal<Purchase | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);

  protected supplierFilter = "";
  protected statusFilter = "";

  protected readonly items = signal<DraftItem[]>([]);
  protected readonly insumoQuery = signal("");

  protected readonly suggestions = computed(() => {
    const q = this.insumoQuery().trim().toLowerCase();
    if (!q) return [];
    const used = new Set(this.items().map((i) => i.insumo.id));
    return this.insumos()
      .filter((i) => !used.has(i.id) && i.name.toLowerCase().includes(q))
      .slice(0, 8);
  });

  protected readonly draftTotal = computed(() =>
    this.items().reduce((sum, i) => sum + i.quantity * i.unitCost, 0),
  );

  protected readonly itemsValid = computed(
    () => this.items().length > 0 && this.items().every((i) => i.quantity > 0 && i.unitCost >= 0),
  );

  protected readonly form = this.fb.nonNullable.group({
    supplierId: ["", Validators.required],
    purchaseDate: [today(), Validators.required],
    warehouse: ["Almacén principal", [Validators.required, Validators.maxLength(100)]],
    notes: ["", Validators.maxLength(1000)],
    received: [false],
  });

  constructor() {
    this.load();
    // Solo proveedores e insumos activos se ofrecen en el formulario.
    this.suppliersService.list().subscribe({ next: (res) => this.suppliers.set(res.suppliers) });
    this.insumosService.list().subscribe({ next: (res) => this.insumos.set(res.insumos) });
  }

  load(): void {
    this.purchasesService.list({ status: this.statusFilter, supplierId: this.supplierFilter }).subscribe({
      next: (res) => {
        this.purchases.set(res.purchases);
        this.metrics.set(res.metrics);
      },
      error: () => this.toast.error("No se pudieron cargar las compras."),
    });
  }

  openCreateModal(): void {
    this.form.reset({
      supplierId: this.suppliers()[0]?.id ?? "",
      purchaseDate: today(),
      warehouse: "Almacén principal",
      notes: "",
      received: false,
    });
    this.items.set([]);
    this.insumoQuery.set("");
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  addItem(insumo: Insumo): void {
    this.items.update((list) => [...list, { insumo, quantity: 1, unitCost: Number(insumo.baseCost) }]);
    this.insumoQuery.set("");
  }

  updateItem(index: number, field: "quantity" | "unitCost", value: number): void {
    this.items.update((list) => list.map((item, i) => (i === index ? { ...item, [field]: Number(value) } : item)));
  }

  removeItem(index: number): void {
    this.items.update((list) => list.filter((_, i) => i !== index));
  }

  save(): void {
    if (this.form.invalid || !this.itemsValid()) return;
    this.saving.set(true);
    const value = this.form.getRawValue();
    const payload = {
      ...value,
      notes: value.notes || undefined,
      items: this.items().map((i) => ({ insumoId: i.insumo.id, quantity: i.quantity, unitCost: i.unitCost })),
    };

    this.purchasesService.create(payload).subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(value.received ? "Compra registrada y stock actualizado." : "Compra registrada como pendiente.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar la compra.");
      },
    });
  }

  receive(purchase: Purchase): void {
    if (!confirm(`¿Marcar la compra #${purchase.folio} como recibida? Se sumará al stock de los insumos.`)) return;
    this.purchasesService.receive(purchase.id).subscribe({
      next: () => {
        this.toast.success("Compra recibida. Stock de insumos actualizado.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo marcar como recibida."),
    });
  }
}
