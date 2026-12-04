import { DecimalPipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { DashboardService, DashboardSummary } from "../../core/services/dashboard.service";
import { ToastService } from "../../core/services/toast.service";

const WEEKDAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

@Component({
  selector: "app-inicio",
  standalone: true,
  imports: [DecimalPipe, RouterLink],
  template: `
    <div class="page-header">
      <div>
        <h1>Inicio</h1>
        <p>Métricas generales de stock, costos y ventas</p>
      </div>
      <button class="btn btn-secondary" (click)="load()">Actualizar</button>
    </div>

    @if (data(); as d) {
      <div class="metrics">
        <div class="card metric"><span class="metric-value">$ {{ d.sales.todayTotal | number: "1.2-2" }}</span><span>Ventas de hoy ({{ d.sales.todayCount }})</span></div>
        <div class="card metric"><span class="metric-value">$ {{ d.sales.monthTotal | number: "1.2-2" }}</span><span>Ventas del mes ({{ d.sales.monthCount }})</span></div>
        <div class="card metric"><span class="metric-value">$ {{ d.purchases.monthTotal | number: "1.2-2" }}</span><span>Compras del mes</span></div>
        <div class="card metric"><span class="metric-value">$ {{ d.stock.insumosValue | number: "1.2-2" }}</span><span>Valor del inventario de insumos</span></div>
        <div class="card metric"><span class="metric-value">{{ d.purchases.pending }}</span><span>Compras pendientes de recibir</span></div>
        <div class="card metric"><span class="metric-value">{{ d.recipes.active }}</span><span>Recetas activas</span></div>
      </div>

      <div class="panels">
        <section class="card chart-card">
          <h2>Ventas de los últimos 7 días</h2>
          <div class="chart" role="img" [attr.aria-label]="chartAriaLabel()">
            @for (day of chartDays(); track day.date) {
              <div class="col" tabindex="0">
                <div class="col-plot">
                  @if (day.labeled) {
                    <span class="cap-label">$ {{ day.total | number: "1.0-0" }}</span>
                  }
                  <div class="bar" [style.height.%]="day.pct"></div>
                </div>
                <span class="day-label" [class.today]="day.isToday">{{ day.label }}</span>
                <div class="tooltip">
                  <strong>{{ day.fullLabel }}</strong>
                  <span>$ {{ day.total | number: "1.2-2" }}</span>
                </div>
              </div>
            }
          </div>
          <details>
            <summary>Ver como tabla</summary>
            <table class="mini">
              <thead><tr><th>Día</th><th>Total</th></tr></thead>
              <tbody>
                @for (day of chartDays(); track day.date) {
                  <tr><td>{{ day.fullLabel }}</td><td>$ {{ day.total | number: "1.2-2" }}</td></tr>
                }
              </tbody>
            </table>
          </details>
        </section>

        <section class="card">
          <h2>Más vendidos del mes</h2>
          @for (p of d.sales.topProducts; track p.productId; let i = $index) {
            <div class="list-row"><span>{{ i + 1 }}. {{ p.name }}</span><strong>{{ p.quantity | number: "1.0-3" }} {{ p.unit }}</strong></div>
          } @empty {
            <p class="empty">Aún no hay ventas este mes.</p>
          }
        </section>

        <section class="card">
          <h2>
            <span class="status-icon" aria-hidden="true">!</span>
            Insumos en stock crítico ({{ d.stock.criticalInsumos.length }})
          </h2>
          @for (i of d.stock.criticalInsumos; track i.id) {
            <div class="list-row">
              <span>{{ i.name }}</span>
              <span class="status">{{ i.currentStock | number: "1.0-3" }} / mín. {{ i.minStock | number: "1.0-3" }} {{ i.unit }}</span>
            </div>
          } @empty {
            <p class="empty">Todos los insumos tienen stock suficiente.</p>
          }
          <a routerLink="/compras" class="link">Ir a Compras →</a>
        </section>

        <section class="card">
          <h2>
            <span class="status-icon" aria-hidden="true">!</span>
            Productos con stock bajo ({{ d.stock.lowStockProducts.length }})
          </h2>
          @for (p of d.stock.lowStockProducts; track p.id) {
            <div class="list-row"><span>{{ p.name }}</span><span class="status">{{ p.stock | number: "1.0-3" }} {{ p.unit }}</span></div>
          } @empty {
            <p class="empty">Ningún producto con stock bajo.</p>
          }
          <a routerLink="/productos" class="link">Ir a Productos →</a>
        </section>
      </div>
    } @else {
      <p class="empty">Cargando métricas…</p>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 1.5rem; }
      .page-header p { color: var(--color-gray-dark); margin: 0; }
      .metrics { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 1rem; margin-bottom: 1.25rem; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; }
      .metric-value { font-size: 1.35rem; font-weight: 700; color: var(--color-blue-dark); }
      .panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1rem; }
      section h2 { font-size: 1rem; margin-bottom: 0.75rem; display: flex; align-items: center; gap: 0.4rem; }
      .chart-card { grid-column: 1 / -1; }
      .chart { display: flex; align-items: stretch; height: 200px; border-bottom: 1px solid var(--color-gray); padding-top: 1.25rem; }
      .col { flex: 1; display: flex; flex-direction: column; align-items: center; position: relative; outline: none; cursor: default; }
      .col-plot { flex: 1; width: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; }
      .bar { width: 100%; max-width: 24px; min-height: 2px; background: #3f7fc0; border-radius: 4px 4px 0 0; margin: 0 1px; }
      .col:hover .bar, .col:focus .bar { background: #2f6aa8; }
      .cap-label { font-size: 0.75rem; color: var(--color-text); margin-bottom: 0.2rem; white-space: nowrap; }
      .day-label { font-size: 0.75rem; color: var(--color-gray-dark); margin-top: 0.35rem; position: absolute; bottom: -1.4rem; }
      .day-label.today { color: var(--color-text); font-weight: 700; }
      .tooltip { display: none; position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); background: var(--color-text); color: var(--color-white); padding: 0.35rem 0.55rem; border-radius: var(--radius-sm); font-size: 0.75rem; white-space: nowrap; flex-direction: column; z-index: 5; pointer-events: none; }
      .col:hover .tooltip, .col:focus .tooltip { display: flex; }
      details { margin-top: 2rem; font-size: 0.85rem; }
      summary { cursor: pointer; color: var(--color-gray-dark); }
      .mini { width: 100%; border-collapse: collapse; margin-top: 0.5rem; }
      .mini th, .mini td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--color-gray); }
      .list-row { display: flex; justify-content: space-between; gap: 0.75rem; padding: 0.4rem 0; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      .status { color: var(--color-warning); font-weight: 600; white-space: nowrap; }
      .status-icon { display: inline-flex; width: 1.1rem; height: 1.1rem; border-radius: 50%; background: var(--color-warning); color: var(--color-white); font-size: 0.75rem; font-weight: 700; align-items: center; justify-content: center; }
      .link { display: inline-block; margin-top: 0.75rem; font-size: 0.85rem; color: var(--color-blue-dark); }
      .empty { color: var(--color-gray-dark); font-size: 0.9rem; }
    `,
  ],
})
export class InicioComponent {
  private readonly dashboardService = inject(DashboardService);
  private readonly toast = inject(ToastService);

  protected readonly data = signal<DashboardSummary | null>(null);

  // Columnas del gráfico: altura relativa al día de mayor venta. Solo se
  // rotula el día de hoy y el máximo; el resto queda en tooltip y tabla.
  protected readonly chartDays = computed(() => {
    const days = this.data()?.sales.last7Days ?? [];
    const max = Math.max(...days.map((d) => d.total), 0);
    const maxIndex = days.findIndex((d) => d.total === max && max > 0);
    return days.map((d, i) => {
      const [y, m, day] = d.date.split("-").map(Number);
      const date = new Date(y, m - 1, day);
      const isToday = i === days.length - 1;
      return {
        ...d,
        isToday,
        pct: max > 0 ? (d.total / max) * 100 : 0,
        labeled: d.total > 0 && (isToday || i === maxIndex),
        label: isToday ? "Hoy" : WEEKDAYS[date.getDay()],
        fullLabel: date.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "short" }),
      };
    });
  });

  protected readonly chartAriaLabel = computed(
    () =>
      "Ventas por día: " +
      this.chartDays()
        .map((d) => `${d.fullLabel} ${d.total.toFixed(2)} pesos`)
        .join(", "),
  );

  constructor() {
    this.load();
  }

  load(): void {
    this.dashboardService.summary().subscribe({
      next: (res) => this.data.set(res),
      error: () => this.toast.error("No se pudieron cargar las métricas."),
    });
  }
}
