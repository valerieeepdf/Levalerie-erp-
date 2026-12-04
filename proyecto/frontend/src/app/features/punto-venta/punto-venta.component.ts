import { DatePipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { ProductsService } from "../../core/services/products.service";
import { CategoriesService } from "../../core/services/categories.service";
import { SalesService } from "../../core/services/sales.service";
import { ToastService } from "../../core/services/toast.service";
import { Product, Category, SaleTicket } from "../../core/models/catalog.model";
import { API_BASE_URL } from "../../core/config/api.config";
import { downloadTicketPdf, printTicket } from "../../core/utils/sales-pdf";

interface CartLine {
  product: Product;
  quantity: number;
}

@Component({
  selector: "app-punto-venta",
  standalone: true,
  imports: [FormsModule, DatePipe],
  template: `
    <div class="pos">
      <section class="catalog">
        <h1>Punto de venta</h1>
        <div class="filters">
          <input class="search" placeholder="Buscar producto..." [(ngModel)]="search" (ngModelChange)="load()" />
          <select [(ngModel)]="categoryFilter" (ngModelChange)="load()">
            <option value="">Todas las categorías</option>
            @for (c of categories(); track c.id) { <option [value]="c.id">{{ c.name }}</option> }
          </select>
        </div>

        <div class="grid">
          @for (product of products(); track product.id) {
            <button class="card prod-btn" [disabled]="Number(product.stock) <= 0" (click)="addToCart(product)">
              <div class="prod-image" [style.backgroundImage]="product.imageUrl ? 'url(' + imgUrl(product.imageUrl) + ')' : ''"></div>
              <strong>{{ product.name }}</strong>
              <span class="stock">Stock: {{ product.stock }} {{ product.unit }}</span>
              <span class="price">$ {{ product.price }}</span>
            </button>
          } @empty {
            <p class="empty">No hay productos disponibles.</p>
          }
        </div>
      </section>

      <aside class="cart card">
        <h2>Carrito</h2>
        <div class="cart-lines">
          @for (line of cart(); track line.product.id) {
            <div class="cart-line">
              <div class="line-info">
                <span class="line-name">{{ line.product.name }}</span>
                <span class="line-unit">$ {{ line.product.price }} / {{ line.product.unit }}</span>
              </div>
              <div class="line-qty">
                <button type="button" (click)="changeQty(line, -1)">-</button>
                <span>{{ line.quantity }}</span>
                <button type="button" (click)="changeQty(line, 1)">+</button>
              </div>
              <span class="line-total">$ {{ (line.quantity * +line.product.price).toFixed(2) }}</span>
            </div>
          } @empty {
            <p class="empty">Agrega productos para iniciar la venta.</p>
          }
        </div>

        <div class="totals">
          <div class="subtotal"><span>Subtotal</span><span>$ {{ total().toFixed(2) }}</span></div>
          <div class="total"><span>Total</span><span>$ {{ total().toFixed(2) }}</span></div>
        </div>

        <button class="btn btn-primary cobrar" [disabled]="cart().length === 0 || checkingOut()" (click)="checkout()">
          {{ checkingOut() ? "Procesando..." : "Cobrar" }}
        </button>
      </aside>
    </div>

    @if (lastTicket()) {
      <div class="modal-backdrop" (click)="closeTicket()">
        <div class="card ticket" (click)="$event.stopPropagation()">
          <h2>{{ lastTicket()!.storeName }}</h2>
          <p class="ticket-meta">Ticket #{{ lastTicket()!.ticketNo }}</p>
          <p class="ticket-meta">Cajero: {{ lastTicket()!.cashierName }}</p>
          <p class="ticket-meta">{{ lastTicket()!.date | date: "medium" }}</p>
          <hr />
          @for (item of lastTicket()!.items; track item.productName) {
            <div class="ticket-item">
              <span>{{ item.quantity }} x {{ item.productName }}</span>
              <span>$ {{ (item.quantity * item.unitPrice).toFixed(2) }}</span>
            </div>
          }
          <hr />
          <div class="ticket-total"><span>Total</span><span>$ {{ lastTicket()!.total.toFixed(2) }}</span></div>
          <div class="ticket-actions">
            <button class="btn btn-secondary" (click)="printTicket(lastTicket()!)">Imprimir</button>
            <button class="btn btn-secondary" (click)="downloadTicketPdf(lastTicket()!)">PDF</button>
            <button class="btn btn-primary" (click)="closeTicket()">Nueva venta</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .pos { display: flex; gap: 1.5rem; align-items: flex-start; }
      .catalog { flex: 1; }
      .filters { display: flex; gap: 0.75rem; margin-bottom: 1rem; }
      .search { flex: 1; padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      select { padding: 0.55rem 0.7rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 0.85rem; }
      .prod-btn { display: flex; flex-direction: column; align-items: flex-start; gap: 0.25rem; padding: 0.75rem; text-align: left; border: none; }
      .prod-btn:disabled { opacity: 0.45; cursor: not-allowed; }
      .prod-image { width: 100%; height: 70px; background: var(--color-gray) center/cover no-repeat; border-radius: var(--radius-sm); margin-bottom: 0.35rem; }
      .stock { font-size: 0.75rem; color: var(--color-gray-dark); }
      .price { font-weight: 700; color: var(--color-blue-dark); }
      .empty { color: var(--color-gray-dark); }

      .cart { width: 320px; position: sticky; top: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }
      .cart h2 { font-size: 1rem; }
      .cart-lines { display: flex; flex-direction: column; gap: 0.6rem; max-height: 340px; overflow-y: auto; }
      .cart-line { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; font-size: 0.85rem; }
      .line-info { display: flex; flex-direction: column; }
      .line-unit { font-size: 0.72rem; color: var(--color-gray-dark); }
      .line-qty { display: flex; align-items: center; gap: 0.4rem; }
      .line-qty button { border: 1px solid var(--color-gray); background: var(--color-white); border-radius: 4px; width: 22px; height: 22px; }
      .line-total { font-weight: 600; min-width: 55px; text-align: right; }
      .totals { border-top: 1px solid var(--color-gray); padding-top: 0.6rem; display: flex; flex-direction: column; gap: 0.25rem; }
      .subtotal, .total { display: flex; justify-content: space-between; font-size: 0.9rem; }
      .total { font-weight: 700; font-size: 1.05rem; color: var(--color-blue-dark); }
      .cobrar { width: 100%; justify-content: center; }

      /* Revisión del proyecto (C3): en tableta y teléfono el carrito va debajo del catálogo. */
      @media (max-width: 900px) {
        .pos { flex-direction: column; }
        .catalog { width: 100%; }
        .cart { width: 100%; position: static; }
        .grid { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
      }
      @media (max-width: 480px) {
        .filters { flex-direction: column; }
        .grid { grid-template-columns: repeat(2, 1fr); gap: 0.6rem; }
      }

      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .ticket { width: 100%; max-width: 340px; font-family: "Courier New", monospace; }
      .ticket h2 { text-align: center; }
      .ticket-meta { font-size: 0.8rem; text-align: center; margin: 0.1rem 0; color: var(--color-gray-dark); }
      .ticket-item { display: flex; justify-content: space-between; font-size: 0.85rem; margin: 0.2rem 0; }
      .ticket-total { display: flex; justify-content: space-between; font-weight: 700; margin: 0.5rem 0 1rem; }
      .ticket-actions { display: flex; gap: 0.5rem; justify-content: center; }
    `,
  ],
})
export class PuntoVentaComponent {
  private readonly productsService = inject(ProductsService);
  private readonly categoriesService = inject(CategoriesService);
  private readonly salesService = inject(SalesService);
  private readonly toast = inject(ToastService);

  protected readonly Number = Number;
  protected readonly printTicket = printTicket;
  protected readonly downloadTicketPdf = downloadTicketPdf;
  protected readonly products = signal<Product[]>([]);
  protected readonly categories = signal<Category[]>([]);
  protected readonly cart = signal<CartLine[]>([]);
  protected readonly checkingOut = signal(false);
  protected readonly lastTicket = signal<SaleTicket | null>(null);

  protected search = "";
  protected categoryFilter = "";

  protected readonly total = computed(() =>
    this.cart().reduce((sum, line) => sum + line.quantity * Number(line.product.price), 0),
  );

  constructor() {
    this.categoriesService.list().subscribe({ next: (res) => this.categories.set(res.categories) });
    this.load();
  }

  imgUrl(path: string): string {
    return `${API_BASE_URL}${path}`;
  }

  load(): void {
    this.productsService
      .list({ search: this.search || undefined, categoryId: this.categoryFilter || undefined, status: "activo" })
      .subscribe({
        next: (res) => this.products.set(res.products),
        error: () => this.toast.error("No se pudieron cargar los productos."),
      });
  }

  addToCart(product: Product): void {
    const existing = this.cart().find((l) => l.product.id === product.id);
    if (existing) {
      this.changeQty(existing, 1);
      return;
    }
    this.cart.update((lines) => [...lines, { product, quantity: 1 }]);
  }

  changeQty(line: CartLine, delta: number): void {
    const newQty = line.quantity + delta;
    if (newQty <= 0) {
      this.cart.update((lines) => lines.filter((l) => l.product.id !== line.product.id));
      return;
    }
    if (newQty > Number(line.product.stock)) {
      this.toast.error("No hay suficiente stock disponible.");
      return;
    }
    this.cart.update((lines) => lines.map((l) => (l.product.id === line.product.id ? { ...l, quantity: newQty } : l)));
  }

  checkout(): void {
    if (this.cart().length === 0) return;
    this.checkingOut.set(true);
    const items = this.cart().map((l) => ({ productId: l.product.id, quantity: l.quantity }));

    this.salesService.checkout(items).subscribe({
      next: (res) => {
        this.checkingOut.set(false);
        this.lastTicket.set(res.sale);
        this.cart.set([]);
        this.toast.success("Venta registrada.");
      },
      error: (err) => {
        this.checkingOut.set(false);
        this.toast.error(err.error?.message ?? "No se pudo procesar la venta.");
        this.load();
      },
    });
  }

  closeTicket(): void {
    this.lastTicket.set(null);
    this.load();
  }
}
