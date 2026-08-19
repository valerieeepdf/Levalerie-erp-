import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { FormsModule } from "@angular/forms";
import { ProductsService } from "../../core/services/products.service";
import { CategoriesService } from "../../core/services/categories.service";
import { ToastService } from "../../core/services/toast.service";
import { Product, Category } from "../../core/models/catalog.model";
import { API_BASE_URL } from "../../core/config/api.config";

const STOCK_UNITS = ["KG", "G", "L", "ML", "PIEZA"];

@Component({
  selector: "app-productos",
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1>Gestión de catálogo</h1>
      </div>
      <button class="btn btn-primary" (click)="openCreateModal()">+ Nuevo producto</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().total }}</span><span>Total de productos</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().active }}</span><span>Productos activos</span></div>
      <div class="card metric"><span class="metric-value">{{ metrics().lowStock }}</span><span>Con stock bajo</span></div>
    </div>

    <div class="filters">
      <input class="search" placeholder="Buscar producto por nombre..." [(ngModel)]="search" (ngModelChange)="load()" />
      <select [(ngModel)]="categoryFilter" (ngModelChange)="load()">
        <option value="">Todas las categorías</option>
        @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
      </select>
      <select [(ngModel)]="statusFilter" (ngModelChange)="load()">
        <option value="">Todos los estados</option>
        <option value="activo">Activo</option>
        <option value="inactivo">Inactivo</option>
      </select>
    </div>

    <div class="grid">
      @for (product of products(); track product.id) {
        <div class="card prod-card">
          <div class="prod-image" [style.backgroundImage]="product.imageUrl ? 'url(' + imgUrl(product.imageUrl) + ')' : ''">
            @if (!product.imageUrl) { <span>Sin imagen</span> }
          </div>
          <div class="prod-body">
            <div class="prod-header">
              <h3>{{ product.name }}</h3>
              <span class="badge" [class.badge-active]="product.active" [class.badge-inactive]="!product.active">
                {{ product.active ? "Activo" : "Inactivo" }}
              </span>
            </div>
            <p class="cat">{{ product.category.name }}</p>
            <p class="stock">Stock: {{ product.stock }} {{ product.unit }}</p>
            <p class="price">$ {{ product.price }}</p>
            <div class="actions">
              <button class="btn btn-secondary" (click)="openEditModal(product)">Editar</button>
              @if (product.active) {
                <button class="btn btn-danger" (click)="deactivate(product)">Desactivar</button>
              }
            </div>
          </div>
        </div>
      } @empty {
        <p class="empty">No hay productos que coincidan con el filtro.</p>
      }
    </div>

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editingId() ? "Editar producto" : "Nuevo producto" }}</h2>

          <div class="field">
            <label for="name">Nombre del producto</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="description">Descripción</label>
            <textarea id="description" formControlName="description" rows="2"></textarea>
          </div>
          <div class="field">
            <label for="type">Tipo</label>
            <input id="type" formControlName="type" placeholder="Pan dulce, pastel, galleta..." />
          </div>
          <div class="field">
            <label for="categoryId">Categoría</label>
            <select id="categoryId" formControlName="categoryId">
              @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="image">Imagen</label>
            <input id="image" type="file" accept="image/png,image/jpeg,image/webp" (change)="onFileSelected($event)" />
            @if (uploadingImage()) { <span class="hint">Subiendo imagen...</span> }
            @if (form.controls.imageUrl.value) { <span class="hint">Imagen cargada ✓</span> }
          </div>
          <div class="field">
            <label for="unit">Unidad de medida</label>
            <select id="unit" formControlName="unit">
              @for (u of units; track u) { <option [value]="u">{{ u }}</option> }
            </select>
          </div>
          <div class="field">
            <label for="price">Precio</label>
            <input id="price" type="number" min="0" step="0.01" formControlName="price" />
          </div>
          @if (!editingId()) {
            <div class="field">
              <label for="initialStock">Stock inicial</label>
              <input id="initialStock" type="number" min="0" step="0.01" formControlName="initialStock" />
            </div>
          }

          <div class="modal-actions">
            <button type="button" class="btn btn-secondary" (click)="closeModal()">Cancelar</button>
            <button type="submit" class="btn btn-primary" [disabled]="form.invalid || saving() || uploadingImage()">Guardar producto</button>
          </div>
        </form>
      </div>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
      .metrics { display: flex; gap: 1rem; margin-bottom: 1.25rem; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 160px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .filters { display: flex; gap: 0.75rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
      .search { flex: 1; min-width: 220px; padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      select { padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1rem; }
      .prod-card { padding: 0; overflow: hidden; display: flex; flex-direction: column; }
      .prod-image { height: 120px; background: var(--color-gray) center/cover no-repeat; display: flex; align-items: center; justify-content: center; color: var(--color-gray-dark); font-size: 0.8rem; }
      .prod-body { padding: 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
      .prod-header { display: flex; justify-content: space-between; align-items: center; }
      .prod-header h3 { font-size: 0.95rem; }
      .cat { font-size: 0.78rem; color: var(--color-gray-dark); margin: 0; }
      .stock, .price { font-size: 0.85rem; margin: 0; }
      .price { font-weight: 700; color: var(--color-blue-dark); }
      .actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; }
      .empty { color: var(--color-gray-dark); }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .modal { width: 100%; max-width: 440px; max-height: 90vh; overflow-y: auto; }
      .modal h2 { font-size: 1.1rem; margin-bottom: 1rem; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
      .hint { font-size: 0.78rem; color: var(--color-gray-dark); }
    `,
  ],
})
export class ProductosComponent {
  private readonly productsService = inject(ProductsService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);

  protected readonly units = STOCK_UNITS;
  protected readonly products = signal<Product[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly metrics = signal({ total: 0, active: 0, lowStock: 0 });
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly uploadingImage = signal(false);
  protected readonly editingId = signal<string | null>(null);

  protected search = "";
  protected categoryFilter = "";
  protected statusFilter = "";

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(150)]],
    description: ["", [Validators.required, Validators.maxLength(500)]],
    type: ["", [Validators.required]],
    categoryId: ["", [Validators.required]],
    imageUrl: [""],
    unit: ["PIEZA", [Validators.required]],
    price: [0, [Validators.required, Validators.min(0)]],
    initialStock: [0, [Validators.min(0)]],
  });

  constructor() {
    this.categoriesService.list().subscribe({ next: (res) => this.categories.set(res.categories) });
    this.load();
  }

  imgUrl(path: string): string {
    return `${API_BASE_URL}${path}`;
  }

  load(): void {
    this.productsService
      .list({ search: this.search || undefined, categoryId: this.categoryFilter || undefined, status: this.statusFilter || undefined })
      .subscribe({
        next: (res) => {
          this.products.set(res.products);
          this.metrics.set(res.metrics);
        },
        error: () => this.toast.error("No se pudieron cargar los productos."),
      });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.uploadingImage.set(true);
    this.productsService.uploadImage(file).subscribe({
      next: (res) => {
        this.uploadingImage.set(false);
        this.form.patchValue({ imageUrl: res.imageUrl });
      },
      error: (err) => {
        this.uploadingImage.set(false);
        this.toast.error(err.error?.message ?? "No se pudo subir la imagen.");
      },
    });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.reset({ name: "", description: "", type: "", categoryId: this.categories()[0]?.id ?? "", imageUrl: "", unit: "PIEZA", price: 0, initialStock: 0 });
    this.modalOpen.set(true);
  }

  openEditModal(product: Product): void {
    this.editingId.set(product.id);
    this.form.reset({
      name: product.name,
      description: product.description,
      type: product.type,
      categoryId: product.categoryId,
      imageUrl: product.imageUrl ?? "",
      unit: product.unit,
      price: Number(product.price),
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
    const { name, description, type, categoryId, imageUrl, unit, price, initialStock } = this.form.getRawValue();
    const id = this.editingId();
    const payload = { name, description, type, categoryId, imageUrl: imageUrl || undefined, unit, price };

    const request = id ? this.productsService.update(id, payload) : this.productsService.create({ ...payload, initialStock });

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? "Producto actualizado." : "Producto creado.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar el producto.");
      },
    });
  }

  deactivate(product: Product): void {
    if (!confirm(`¿Desactivar "${product.name}"?`)) return;
    this.productsService.deactivate(product.id).subscribe({
      next: () => {
        this.toast.success("Producto desactivado.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo desactivar."),
    });
  }
}
