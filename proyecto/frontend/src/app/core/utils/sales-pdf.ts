import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { SaleSummary, SaleTicket } from "../models/catalog.model";

// Generación de PDF en el navegador para tickets (RNF4 de Punto de Venta y
// RF4/RF5 de Historial de Ventas). Todos los tickets incluyen los datos de la
// panadería Levalerie (RNF4 de Historial).
const STORE = {
  name: "Levalerie",
  subtitle: "Panadería",
};

const money = (value: number) => `$ ${value.toFixed(2)}`;
const dateTime = (value: string) =>
  new Date(value).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });

function buildTicket(ticket: SaleTicket): jsPDF {
  // Formato de rollo térmico de 80 mm; el alto crece con el número de renglones.
  const height = 70 + ticket.items.length * 9;
  const doc = new jsPDF({ unit: "mm", format: [80, height] });
  const center = 40;
  let y = 10;

  doc.setFont("courier", "bold").setFontSize(14);
  doc.text(ticket.storeName || STORE.name, center, y, { align: "center" });
  y += 5;
  doc.setFont("courier", "normal").setFontSize(8);
  doc.text(STORE.subtitle, center, y, { align: "center" });
  y += 6;
  doc.text(`Ticket #${ticket.ticketNo}`, center, y, { align: "center" });
  y += 4;
  doc.text(`Cajero: ${ticket.cashierName}`, center, y, { align: "center" });
  y += 4;
  doc.text(dateTime(ticket.date), center, y, { align: "center" });
  y += 3;
  doc.line(5, y, 75, y);
  y += 5;

  for (const item of ticket.items) {
    const name = doc.splitTextToSize(item.productName, 45) as string[];
    doc.text(name[0], 5, y);
    doc.text(money(item.quantity * item.unitPrice), 75, y, { align: "right" });
    y += 4;
    doc.setTextColor(110);
    doc.text(`  ${item.quantity} x ${money(item.unitPrice)}`, 5, y);
    doc.setTextColor(0);
    y += 5;
  }

  doc.line(5, y, 75, y);
  y += 6;
  doc.setFont("courier", "bold").setFontSize(11);
  doc.text("TOTAL", 5, y);
  doc.text(money(ticket.total), 75, y, { align: "right" });
  y += 8;
  doc.setFont("courier", "normal").setFontSize(8);
  doc.text("¡Gracias por su compra!", center, y, { align: "center" });
  return doc;
}

export function downloadTicketPdf(ticket: SaleTicket): void {
  buildTicket(ticket).save(`ticket-${ticket.ticketNo}.pdf`);
}

export function printTicket(ticket: SaleTicket): void {
  const doc = buildTicket(ticket);
  doc.autoPrint();
  window.open(doc.output("bloburl"), "_blank");
}

export function downloadSalesHistoryPdf(
  sales: SaleSummary[],
  metrics: { count: number; total: number },
  range: { from?: string; to?: string },
): void {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  doc.setFont("helvetica", "bold").setFontSize(16);
  doc.text(`${STORE.name} — Historial de ventas`, 14, 18);
  doc.setFont("helvetica", "normal").setFontSize(10);
  const rangeText =
    range.from || range.to
      ? `Periodo: ${range.from ?? "inicio"} a ${range.to ?? "hoy"}`
      : "Periodo: todas las ventas";
  doc.text(rangeText, 14, 25);
  doc.text(`Generado: ${dateTime(new Date().toISOString())}`, 14, 30);

  autoTable(doc, {
    startY: 36,
    head: [["Ticket", "Fecha", "Cajero", "Productos", "Total"]],
    body: sales.map((s) => [`#${s.ticketNo}`, dateTime(s.date), s.cashierName, String(s.itemCount), money(s.total)]),
    foot: [["", "", "", `${metrics.count} ventas`, money(metrics.total)]],
    headStyles: { fillColor: [91, 127, 166] },
    footStyles: { fillColor: [214, 228, 240], textColor: 20 },
    columnStyles: { 3: { halign: "right" }, 4: { halign: "right" } },
  });

  doc.save(`historial-ventas${range.from ? "-" + range.from : ""}${range.to ? "_" + range.to : ""}.pdf`);
}
