import { Component, inject, signal } from "@angular/core";
import { ReactiveFormsModule, FormBuilder, Validators } from "@angular/forms";
import { CategoriesService } from "../../core/services/categories.service";
import { ToastService } from "../../core/services/toast.service";
import { AuthService } from "../../core/services/auth.service";
import { Category } from "../../core/models/catalog.model";

@Component({
  selector: "app-categorias",
  standalone: true,
  imports: [ReactiveFormsModule],
  template: `
    <div class="page-header">
      <div>
        <h1>Categorías</h1>
        <p>Organizar catálogo de productos</p>
      </div>
      @if (isAdmin()) {
        <button class="btn btn-primary" (click)="openCreateModal()">+ Nueva categoría</button>
      }
    </div>

    <div class="grid">
      @for (category of categories(); track category.id) {
        <div class="card cat-card">
          <div class="cat-header">
            <h3>{{ category.name }}</h3>
            <span class="badge" [class.badge-active]="category.active" [class.badge-inactive]="!category.active">
              {{ category.active ? "Activa" : "Inactiva" }}
            </span>
          </div>
          <p class="desc">{{ category.description }}</p>
          @if (isAdmin()) {
            <div class="actions">
              <button class="btn btn-secondary" (click)="openEditModal(category)">Editar</button>
              @if (category.active) {
                <button class="btn btn-danger" (click)="deactivate(category)">Desactivar</button>
              }
            </div>
          }
        </div>
      } @empty {
        <p class="empty">No hay categorías registradas todavía.</p>
      }
    </div>

    @if (modalOpen()) {
      <div class="modal-backdrop" (click)="closeModal()">
        <form class="card modal" (click)="$event.stopPropagation()" [formGroup]="form" (ngSubmit)="save()">
          <h2>{{ editingId() ? "Editar categoría" : "Nueva categoría" }}</h2>

          <div class="field">
            <label for="name">Nombre</label>
            <input id="name" formControlName="name" />
          </div>
          <div class="field">
            <label for="description">Descripción</label>
            <textarea id="description" formControlName="description" rows="3"></textarea>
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
      .page-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 1.5rem;
      }
      .page-header p {
        color: var(--color-gray-dark);
        margin: 0;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
        gap: 1rem;
      }
      .cat-card {
        display: flex;
        flex-direction: column;
        gap: 0.5rem;
      }
      .cat-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      .cat-header h3 {
        font-size: 1rem;
      }
      .desc {
        color: var(--color-gray-dark);
        font-size: 0.88rem;
        flex: 1;
        margin: 0;
      }
      .actions {
        display: flex;
        gap: 0.5rem;
        margin-top: 0.5rem;
      }
      .empty {
        color: var(--color-gray-dark);
      }
      .modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.4);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 500;
      }
      .modal {
        width: 100%;
        max-width: 420px;
      }
      .modal h2 {
        font-size: 1.1rem;
        margin-bottom: 1rem;
      }
      .modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
        margin-top: 0.5rem;
      }
    `,
  ],
})
export class CategoriasComponent {
  private readonly categoriesService = inject(CategoriesService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);

  protected readonly categories = signal<Category[]>([]);
  protected readonly modalOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly editingId = signal<string | null>(null);
  protected readonly isAdmin = () => this.auth.role() === "ADMIN";

  protected readonly form = this.fb.nonNullable.group({
    name: ["", [Validators.required, Validators.maxLength(120)]],
    description: ["", [Validators.required, Validators.maxLength(500)]],
  });

  constructor() {
    this.load();
  }

  private load(): void {
    this.categoriesService.list(true).subscribe({
      next: (res) => this.categories.set(res.categories),
      error: () => this.toast.error("No se pudieron cargar las categorías."),
    });
  }

  openCreateModal(): void {
    this.editingId.set(null);
    this.form.reset({ name: "", description: "" });
    this.modalOpen.set(true);
  }

  openEditModal(category: Category): void {
    this.editingId.set(category.id);
    this.form.reset({ name: category.name, description: category.description });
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

    const request = id ? this.categoriesService.update(id, payload) : this.categoriesService.create(payload);

    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.modalOpen.set(false);
        this.toast.success(id ? "Categoría actualizada." : "Categoría creada.");
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(err.error?.message ?? "No se pudo guardar la categoría.");
      },
    });
  }

  deactivate(category: Category): void {
    if (!confirm(`¿Desactivar la categoría "${category.name}"?`)) return;
    this.categoriesService.deactivate(category.id).subscribe({
      next: () => {
        this.toast.success("Categoría desactivada.");
        this.load();
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo desactivar."),
    });
  }
}
