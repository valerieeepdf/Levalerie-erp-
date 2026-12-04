import { DecimalPipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, FormsModule, Validators } from "@angular/forms";
import { RecipesService } from "../../core/services/recipes.service";
import { ProductsService } from "../../core/services/products.service";
import { CategoriesService } from "../../core/services/categories.service";
import { InsumosService } from "../../core/services/insumos.service";
import { ToastService } from "../../core/services/toast.service";
import { Category, Insumo, Product, Recipe } from "../../core/models/catalog.model";

const STOCK_UNITS = ["PIEZA", "KG", "G", "L", "ML"];

interface DraftItem {
  insumo: Insumo;
  quantity: number;
}

@Component({
  selector: "app-recetas",
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, DecimalPipe],
  template: `
    <div class="page-header">
      <div>
        <h1>Recetas</h1>
      </div>
      <button class="btn btn-primary" (click)="openCreateModal()">+ Nueva receta</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().total }}</span><span>Total de recetas</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().availableStock | number: "1.0-3" }}</span><span>Stock disponible asociado a recetas</span></div>
    </div>

    <div class="filters">
      <input class="search" placeholder="Buscar por producto o nombre de receta..." [(ngModel)]="search" (keyup.enter)="load()" />
      <select [(ngModel)]="categoryFilter">
        <option value="">Todas las categorías</option>
        @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
      </select>
      <select [(ngModel)]="statusFilter">
        <option value="">Todos los estados</option>
        <option value="activo">Activas</option>
        <option value="inactivo">Inactivas</option>
      </select>
      <button class="btn btn-primary" (click)="load()">Aplicar filtro</button>
      <button class="btn btn-secondary" (click)="clearFilters()">Limpiar filtro</button>
    </div>

    <div class="table-wrap card">
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Producto final</th>
            <th>Ingredientes</th>
            <th>Rendimiento</th>
            <th>Costo total</th>
            <th>Costo por unidad</th>
            <th>Stock disponible</th>
            <th>Estado</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (recipe of recipes(); track recipe.id) {
            <tr>
              <td>{{ recipe.name }}</td>
              <td>{{ recipe.product.name }}</td>
              <td>{{ recipe.ingredientCount }}</td>
              <td>{{ recipe.yieldQty | number: "1.0-3" }} {{ recipe.yieldUnit }}</td>
              <td>{{ recipe.totalCost | number: "1.2-2" }}</td>
              <td>{{ recipe.unitCost | number: "1.2-2" }}</td>
              <td>{{ recipe.productStock | number: "1.0-3" }} {{ recipe.product.unit }}</td>
              <td>
                <span class="badge" [class.badge-active]="recipe.active" [class.badge-inactive]="!recipe.active">
                  {{ recipe.active ? "Activa" : "Inactiva" }}
                </span>
              </td>
              <td class="row-actions">
                <button class="btn btn-secondary" (click)="viewing.set(recipe)">Ver</button>
                <button class="btn btn-secondary" (click)="openEditModal(recipe)">Editar</button>
                @if (recipe.active) {
                  <button class="btn btn-danger" (click)="deactivate(recipe)">Desactivar</button>
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="9" class="empty">No hay recetas que coincidan con el filtro.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (viewing(); as recipe) {
      <div class="modal-backdrop" (click)="viewing.set(null)">
        <div class="card modal" (click)="$event.stopPropagation()">
          <h2>{{ recipe.name }}</h2>
          <p class="sub">Producto final: <strong>{{ recipe.product.name }}</strong> · Rinde {{ recipe.yieldQty | number: "1.0-3" }} {{ recipe.yieldUnit }}</p>
          <table class="mini">
            <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo</th></tr></thead>
            <tbody>
              @for (item of recipe.items; track item.id) {
                <tr>
                  <td>{{ item.insumo.name }}</td>
                  <td>{{ item.quantity | number: "1.0-3" }} {{ item.insumo.unit }}</td>
                  <td>{{ +item.quantity * +item.insumo.baseCost | number: "1.2-2" }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="totals">
            Costo total: <strong>{{ recipe.totalCost | number: "1.2-2" }}</strong> ·
            Costo por unidad: <strong>{{ recipe.unitCost | number: "1.2-2" }}</strong> ·
            Lotes posibles con el stock actual: <strong>{{ recipe.possibleBatches }}</strong>
          </p>
          <h3>Instrucciones</h3>
          <p class="instructions">{{ recipe.instructions }}</p>
          <div class="modal-actions">
            <button class="btn btn-secondary" (click)="viewing.set(null)">Cerrar</button>
          </div>
        </div>
      </div>
    }

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal wide" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editingId() ? "Editar receta" : "Nueva receta" }}</h2>

          <div class="field">
            <label for="name">Nombre de la receta</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="productId">Producto final</label>
            <select id="productId" formControlName="productId">
              @for (p of products(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }
            </select>
          </div>
          <div class="row">
            <div class="field">
              <label for="yieldQty">Rendimiento</label>
              <input id="yieldQty" type="number" min="0" step="0.01" formControlName="yieldQty" />
            </div>
            <div class="field">
              <label for="yieldUnit">Unidad de rendimiento</label>
              <select id="yieldUnit" formControlName="yieldUnit">
                @for (u of units; track u) { <option [value]="u">{{ u }}</option> }
              </select>
            </div>
          </div>
          <div class="field">
            <label for="instructions">Instrucciones</label>
            <textarea id="instructions" rows="4" formControlName="instructions"></textarea>
          </div>

          <div class="ingredients">
            <label for="insumoSearch">Insumos</label>
            <div class="search-row">
              <input id="insumoSearch" placeholder="Escribe para buscar un insumo..." [ngModel]="insumoQuery()" (ngModelChange)="insumoQuery.set($event)" [ngModelOptions]="{ standalone: true }" autocomplete="off" />
              <button type="button" class="btn btn-secondary" (click)="insumoQuery.set('')">Limpiar búsqueda</button>
            </div>
            @if (suggestions().length) {
              <ul class="suggestions">
                @for (insumo of suggestions(); track insumo.id) {
                  <li><button type="button" (click)="addItem(insumo)">{{ insumo.name }} <small>({{ insumo.unit }} · {{ insumo.baseCost | number: "1.2-2" }})</small></button></li>
                }
              </ul>
            }

            <table class="mini">
              <thead><tr><th>Insumo</th><th>Cantidad</th><th>Costo</th><th></th></tr></thead>
              <tbody>
                @for (item of items(); track item.insumo.id; let i = $index) {
                  <tr>
                    <td>{{ item.insumo.name }}</td>
                    <td class="qty">
                      <input type="number" min="0" step="0.001" [ngModel]="item.quantity" (ngModelChange)="setQuantity(i, $event)" [ngModelOptions]="{ standalone: true }" />
                      {{ item.insumo.unit }}
                    </td>
                    <td>{{ item.quantity * +item.insumo.baseCost | number: "1.2-2" }}</td>
                    <td><button type="button" class="btn btn-danger" (click)="removeItem(i)">Quitar</button></td>
                  </tr>
                } @empty {
                  <tr><td colspan="4" class="empty">Agrega al menos un insumo.</td></tr>
                }
              </tbody>
            </table>
            <p class="totals">
              Costo total estimado: <strong>{{ draftTotal() | number: "1.2-2" }}</strong> ·
              Costo por unidad: <strong>{{ draftUnitCost() | number: "1.2-2" }}</strong>
            </p>
          </div>

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="form.invalid || !itemsValid() || saving()">Guardar receta</button>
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
      .search { flex: 1; min-width: 220px; padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      select { padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .table-wrap { padding: 0; overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      th { color: var(--color-gray-dark); font-size: 0.78rem; text-transform: uppercase; }
      .row-actions { display: flex; gap: 0.4rem; }
      .empty { text-align: center; color: var(--color-gray-dark); padding: 1.5rem; }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 520px; max-height: 90vh; overflow-y: auto; }
      .modal.wide { max-width: 640px; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 0.75rem; }
      .modal h3 { font-size: 0.95rem; margin: 1rem 0 0.4rem; }
      .sub { color: var(--color-gray-dark); margin: 0 0 0.75rem; }
      .instructions { white-space: pre-wrap; margin: 0; }
      .row { display: flex; gap: 0.75rem; }
      .row .field { flex: 1; }
      .ingredients { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 1rem; }
      .ingredients > label { font-weight: 600; font-size: 0.88rem; }
      .search-row { display: flex; gap: 0.5rem; }
      .search-row input { flex: 1; padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .suggestions { list-style: none; margin: 0; padding: 0; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); max-height: 160px; overflow-y: auto; }
      .suggestions button { width: 100%; text-align: left; background: none; border: none; padding: 0.5rem 0.7rem; cursor: pointer; font: inherit; }
      .suggestions button:hover { background: var(--color-blue-light); }
      .mini th, .mini td { padding: 0.45rem 0.6rem; }
      .qty input { width: 90px; padding: 0.35rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .totals { margin: 0.5rem 0 0; font-size: 0.9rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    `,
  ],
})
export class RecetasComponent {
  private readonly recipesService = inject(RecipesService);
  private readonly productsService = inject(ProductsService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly insumosService = inject(InsumosService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly units = STOCK_UNITS;
  protected readonly recipes = signal<Recipe[]>([]);
  protected readonly metrics = signal({ total: 0, active: 0, availableStock: 0 });
  protected readonly categories = signal<Category[]>([]);
  protected readonly products = signal<Product[]>([]);
  protected readonly insumos = signal<Insumo[]>([]);
  protected readonly viewing = signal<Recipe | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editingId = signal<string | null>(null);

  protected search = "";
  protected categoryFilter = "";
  protected statusFilter = "";

  protected readonly items = signal<DraftItem[]>([]);
  protected readonly insumoQuery = signal("");

  // Autocompletado: insumos activos que coinciden y aún no están en la receta.
  protected readonly suggestions = computed(() => {
    const q = this.insumoQuery().trim().toLowerCase();
    if (!q) return [];
    const used = new Set(this.items().map((i) => i.insumo.id));
    return this.insumos()
      .filter((i) => !used.has(i.id) && i.name.toLowerCase().includes(q))
      .slice(0, 8);
  });

  protected readonly draftTotal = computed(() =>
    this.items().reduce((sum, i) => sum + i.quantity * Number(i.insumo.baseCost), 0),
  );

  protected readonly itemsValid = computed(
    () => this.items().length > 0 && this.items().every((i) => i.quantity > 0),
  );

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(150)]],
    productId: ["", Validators.required],
    instructions: ["", [Validators.required, Validators.maxLength(5000)]],
    yieldQty: [1, [Validators.required, Validators.min(0.001)]],
    yieldUnit: ["PIEZA", Validators.required],
  });

  constructor() {
    this.load();
    this.categoriesService.list().subscribe({ next: (res) => this.categories.set(res.categories) });
    // Solo productos e insumos activos aparecen en el formulario (RNF4).
    this.productsService.list({ status: "activo" }).subscribe({ next: (res) => this.products.set(res.products) });
    this.insumosService.list().subscribe({ next: (res) => this.insumos.set(res.insumos) });
  }

  protected draftUnitCost(): number {
    const yieldQty = Number(this.form.controls.yieldQty.value);
    return yieldQty > 0 ? this.draftTotal() / yieldQty : 0;
  }

  load(): void {
    this.recipesService
      .list({ search: this.search, categoryId: this.categoryFilter, status: this.statusFilter })
      .subscribe({
        next: (res) => {
          this.recipes.set(res.recipes);
          this.metrics.set(res.metrics);
        },
        error: () => this.toast.error("No se pudieron cargar las recetas."),
      });
  }

  clearFilters(): void {
    this.search = "";
    this.categoryFilter = "";
    this.statusFilter = "";
    this.load();
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.reset({
      name: "",
      productId: this.products()[0]?.id ?? "",
      instructions: "",
      yieldQty: 1,
      yieldUnit: "PIEZA",
    });
    this.items.set([]);
    this.insumoQuery.set("");
    this.modalOpen.set(true);
  }

  openEditModal(recipe: Recipe): void {
    this.editingId.set(recipe.id);
    this.form.reset({
      name: recipe.name,
      productId: recipe.productId,
      instructions: recipe.instructions,
      yieldQty: Number(recipe.yieldQty),
      yieldUnit: recipe.yieldUnit,
    });
    this.items.set(recipe.items.map((i) => ({ insumo: i.insumo, quantity: Number(i.quantity) })));
    this.insumoQuery.set("");
    this.modalOpen.set(true);
  }

  closeModal(): void {
    this.modalOpen.set(false);
  }

  addItem(insumo: Insumo): void {
    this.items.update((list) => [...list, { insumo, quantity: 1 }]);
    this.insumoQuery.set("");
  }

  setQuantity(index: number, value: number): void {
    this.items.update((list) => list.map((item, i) => (i === index ? { ...item, quantity: Number(value) } : item)));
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
      yieldQty: Number(value.yieldQty),
      items: this.items().map((i) => ({ insumoId: i.insumo.id, quantity: i.quantity })),
    };
    const id = this.editingId();
    const request = id ? this.recipesService.update(id, payload) : this.recipesService.create(payload);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? "Receta actualizada." : "Receta creada.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar la receta.");
      },
    });
  }

  deactivate(recipe: Recipe): void {
    if (!confirm(`¿Desactivar la receta "${recipe.name}"?`)) return;
    this.recipesService.deactivate(recipe.id).subscribe({
      next: () => {
        this.toast.success("Receta desactivada.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo desactivar."),
    });
  }
}
