import { DatePipe, DecimalPipe } from "@angular/common";
import { Component, inject, signal } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { SalesService } from "../../core/services/sales.service";
import { ToastService } from "../../core/services/toast.service";
import { SaleSummary, SaleTicket } from "../../core/models/catalog.model";
import { downloadSalesHistoryPdf, downloadTicketPdf, printTicket } from "../../core/utils/sales-pdf";

@Component({
  selector: "app-historial-ventas",
  standalone: true,
  imports: [FormsModule, DecimalPipe, DatePipe],
  template: `
    <div class="page-header">
      <div>
        <h1>Historial de ventas</h1>
      </div>
      <button class="btn btn-secondary" (click)="exportHistory()" [disabled]="!sales().length">Exportar historial a PDF</button>
    </div>

    <div class="metrics">
      <div class="card metric"><span class="metric-value">{{ metrics().count }}</span><span>Ventas en el periodo</span></div>
      <div class="card metric"><span class="metric-value">$ {{ metrics().total | number: "1.2-2" }}</span><span>Total vendido</span></div>
    </div>

    <div class="filters">
      <label>Desde <input type="date" [(ngModel)]="from" /></label>
      <label>Hasta <input type="date" [(ngModel)]="to" /></label>
      <button class="btn btn-primary" (click)="load()">Aplicar filtro</button>
      <button class="btn btn-secondary" (click)="clearFilters()">Limpiar</button>
    </div>

    <div class="table-wrap card">
      <table>
        <thead>
          <tr>
            <th>Ticket</th>
            <th>Fecha</th>
            <th>Cajero</th>
            <th>Productos</th>
            <th>Total</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          @for (sale of sales(); track sale.id) {
            <tr>
              <td>#{{ sale.ticketNo }}</td>
              <td>{{ sale.date | date: "dd/MM/yyyy HH:mm" }}</td>
              <td>{{ sale.cashierName }}</td>
              <td>{{ sale.itemCount }}</td>
              <td>$ {{ sale.total | number: "1.2-2" }}</td>
              <td class="row-actions">
                <button class="btn btn-secondary" (click)="view(sale)">Ver</button>
                <button class="btn btn-secondary" (click)="print(sale)">Imprimir</button>
              </td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="empty">No hay ventas en el periodo seleccionado.</td></tr>
          }
        </tbody>
      </table>
    </div>

    @if (detail(); as ticket) {
      <div class="modal-backdrop" (click)="detail.set(null)">
        <div class="card ticket" (click)="$event.stopPropagation()">
          <h2>{{ ticket.storeName }}</h2>
          <p class="ticket-meta">Ticket #{{ ticket.ticketNo }}</p>
          <p class="ticket-meta">Cajero: {{ ticket.cashierName }}</p>
          <p class="ticket-meta">{{ ticket.date | date: "medium" }}</p>
          <hr />
          @for (item of ticket.items; track $index) {
            <div class="ticket-item">
              <span>{{ item.quantity }} × {{ item.productName }}</span>
              <span>$ {{ item.quantity * item.unitPrice | number: "1.2-2" }}</span>
            </div>
            <div class="ticket-sub">$ {{ item.unitPrice | number: "1.2-2" }} c/u</div>
          }
          <hr />
          <div class="ticket-total"><span>Total</span><span>$ {{ ticket.total | number: "1.2-2" }}</span></div>
          <div class="ticket-actions">
            <button class="btn btn-secondary" (click)="printTicket(ticket)">Imprimir ticket</button>
            <button class="btn btn-primary" (click)="downloadTicketPdf(ticket)">Exportar a PDF</button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .page-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
      .metrics { display: flex; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap; }
      .metric { display: flex; flex-direction: column; gap: 0.25rem; min-width: 180px; }
      .metric-value { font-size: 1.4rem; font-weight: 700; color: var(--color-blue-dark); }
      .filters { display: flex; gap: 0.75rem; margin-bottom: 1rem; flex-wrap: wrap; align-items: center; }
      .filters label { display: flex; gap: 0.4rem; align-items: center; font-size: 0.88rem; }
      .filters input { padding: 0.5rem 0.6rem; border: 1px solid var(--color-gray); border-radius: var(--radius-sm); }
      .table-wrap { padding: 0; overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; }
      th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid var(--color-gray); font-size: 0.9rem; }
      th { color: var(--color-gray-dark); font-size: 0.78rem; text-transform: uppercase; }
      .row-actions { display: flex; gap: 0.4rem; }
      .empty { text-align: center; color: var(--color-gray-dark); padding: 1.5rem; }
      .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; z-index: 500; }
      .ticket { width: 100%; max-width: 360px; font-family: "Courier New", monospace; max-height: 90vh; overflow-y: auto; }
      .ticket h2 { text-align: center; }
      .ticket-meta { font-size: 0.8rem; text-align: center; margin: 0.1rem 0; color: var(--color-gray-dark); }
      .ticket-item { display: flex; justify-content: space-between; font-size: 0.85rem; margin-top: 0.3rem; }
      .ticket-sub { font-size: 0.75rem; color: var(--color-gray-dark); }
      .ticket-total { display: flex; justify-content: space-between; font-weight: 700; margin: 0.5rem 0 1rem; }
      .ticket-actions { display: flex; gap: 0.5rem; justify-content: center; }
    `,
  ],
})
export class HistorialVentasComponent {
  private readonly salesService = inject(SalesService);
  private readonly toast = inject(ToastService);

  protected readonly sales = signal<SaleSummary[]>([]);
  protected readonly metrics = signal({ count: 0, total: 0 });
  protected readonly detail = signal<SaleTicket | null>(null);
  protected readonly printTicket = printTicket;
  protected readonly downloadTicketPdf = downloadTicketPdf;

  protected from = "";
  protected to = "";
  // Rango con el que se cargó la tabla actual (el PDF exporta exactamente eso).
  private loadedRange: { from?: string; to?: string } = {};

  constructor() {
    this.load();
  }

  load(): void {
    if (this.from && this.to && this.from > this.to) {
      this.toast.error("La fecha 'Desde' debe ser anterior o igual a 'Hasta'.");
      return;
    }
    const range = { from: this.from || undefined, to: this.to || undefined };
    this.salesService.list(range).subscribe({
      next: (res) => {
        this.sales.set(res.sales);
        this.metrics.set(res.metrics);
        this.loadedRange = range;
      },
      error: (err) => this.toast.error(err.error?.message ?? "No se pudo cargar el historial."),
    });
  }

  clearFilters(): void {
    this.from = "";
    this.to = "";
    this.load();
  }

  view(sale: SaleSummary): void {
    this.salesService.getTicket(sale.id).subscribe({
      next: (res) => this.detail.set(res.sale),
      error: () => this.toast.error("No se pudo cargar el detalle de la venta."),
    });
  }

  print(sale: SaleSummary): void {
    this.salesService.getTicket(sale.id).subscribe({
      next: (res) => printTicket(res.sale),
      error: () => this.toast.error("No se pudo generar el ticket."),
    });
  }

  exportHistory(): void {
    downloadSalesHistoryPdf(this.sales(), this.metrics(), this.loadedRange);
    this.toast.success("Historial exportado a PDF.");
  }
}
