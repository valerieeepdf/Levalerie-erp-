import { TestBed } from "@angular/core/testing";
import { of, throwError } from "rxjs";
import { vi } from "vitest";

import { PuntoVentaComponent } from "./punto-venta.component";
import { ProductsService } from "../../core/services/products.service";
import { CategoriesService } from "../../core/services/categories.service";
import { SalesService } from "../../core/services/sales.service";
import { ToastService } from "../../core/services/toast.service";

// Práctica 8 - pruebas unitarias del carrito del punto de venta.
// Los servicios se cambian por dobles de prueba (no se llama a la API).

const concha = { id: "p1", name: "Concha", price: "12.50", stock: "3", unit: "PIEZA", active: true };

describe("PuntoVentaComponent (carrito)", () => {
  let pos: any;
  let toast: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let ventas: { checkout: ReturnType<typeof vi.fn> };
  let productos: { list: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    toast = { success: vi.fn(), error: vi.fn() };
    ventas = { checkout: vi.fn() };
    productos = { list: vi.fn(() => of({ products: [concha] })) };

    TestBed.configureTestingModule({
      imports: [PuntoVentaComponent],
      providers: [
        { provide: ProductsService, useValue: productos },
        { provide: CategoriesService, useValue: { list: () => of({ categories: [] }) } },
        { provide: SalesService, useValue: ventas },
        { provide: ToastService, useValue: toast },
      ],
    });
    pos = TestBed.createComponent(PuntoVentaComponent).componentInstance;
  });

  it("caso válido: agregar dos veces el mismo producto suma la cantidad y el total", () => {
    pos.addToCart(concha);
    pos.addToCart(concha);

    expect(pos.cart().length).toBe(1);
    expect(pos.cart()[0].quantity).toBe(2);
    expect(pos.total()).toBe(25);
  });

  it("caso límite: se puede llegar exactamente al stock disponible", () => {
    pos.addToCart(concha);
    pos.changeQty(pos.cart()[0], 2); // 1 + 2 = 3 = stock

    expect(pos.cart()[0].quantity).toBe(3);
    expect(pos.total()).toBe(37.5);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("caso inválido: pasar el stock no cambia la cantidad y avisa", () => {
    pos.addToCart(concha);
    pos.changeQty(pos.cart()[0], 3); // 1 + 3 = 4 > stock

    expect(pos.cart()[0].quantity).toBe(1);
    expect(toast.error).toHaveBeenCalledWith("No hay suficiente stock disponible.");
  });

  it("caso límite: bajar a 0 quita el producto del carrito", () => {
    pos.addToCart(concha);
    pos.changeQty(pos.cart()[0], -1);

    expect(pos.cart().length).toBe(0);
    expect(pos.total()).toBe(0);
  });

  it("caso de error: si la API rechaza la venta, se avisa, el carrito se queda y se recargan los productos", () => {
    ventas.checkout.mockReturnValue(
      throwError(() => ({ error: { message: 'Stock insuficiente para "Concha".' } })),
    );
    pos.addToCart(concha);
    productos.list.mockClear();

    pos.checkout();

    expect(toast.error).toHaveBeenCalledWith('Stock insuficiente para "Concha".');
    expect(pos.cart().length).toBe(1);
    expect(pos.checkingOut()).toBe(false);
    expect(productos.list).toHaveBeenCalledTimes(1);
  });

  it("caso válido: al cobrar se manda solo id y cantidad, y se vacía el carrito", () => {
    ventas.checkout.mockReturnValue(of({ sale: { id: "v1", ticketNo: 1, total: 25, items: [] } }));
    pos.addToCart(concha);
    pos.addToCart(concha);

    pos.checkout();

    expect(ventas.checkout).toHaveBeenCalledWith([{ productId: "p1", quantity: 2 }]);
    expect(pos.cart().length).toBe(0);
    expect(toast.success).toHaveBeenCalledWith("Venta registrada.");
  });
});
