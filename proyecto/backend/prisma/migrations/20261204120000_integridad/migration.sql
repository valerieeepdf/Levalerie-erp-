-- Integridad de datos en la propia base de datos (defensa en profundidad):
-- aunque alguien se salte la API, la BD no acepta datos inconsistentes.

-- DEF-01: el nombre del proveedor ahora es único. Antes, un doble clic en
-- «Guardar» creaba dos proveedores (revisar y luego insertar no es atómico).
CREATE UNIQUE INDEX "Supplier_name_key" ON "Supplier"("name");

-- Nombres sin texto vacío
ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_name_no_vacio" CHECK (btrim("name") <> '');
ALTER TABLE "Category" ADD CONSTRAINT "Category_name_no_vacio" CHECK (btrim("name") <> '');
ALTER TABLE "Insumo"   ADD CONSTRAINT "Insumo_name_no_vacio"   CHECK (btrim("name") <> '');
ALTER TABLE "Product"  ADD CONSTRAINT "Product_name_no_vacio"  CHECK (btrim("name") <> '');
ALTER TABLE "Recipe"   ADD CONSTRAINT "Recipe_name_no_vacio"   CHECK (btrim("name") <> '');

-- Existencias, costos y precios. El stock nunca puede quedar negativo: si dos
-- ventas al mismo tiempo pasan la revisión de stock, la segunda falla aquí.
ALTER TABLE "Insumo" ADD CONSTRAINT "Insumo_currentStock_no_negativo" CHECK ("currentStock" >= 0);
ALTER TABLE "Insumo" ADD CONSTRAINT "Insumo_minStock_no_negativo"     CHECK ("minStock" >= 0);
ALTER TABLE "Insumo" ADD CONSTRAINT "Insumo_baseCost_no_negativo"     CHECK ("baseCost" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_no_negativo" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "Product_price_positivo"    CHECK ("price" > 0);

-- Recetas
ALTER TABLE "Recipe"     ADD CONSTRAINT "Recipe_yieldQty_positivo"     CHECK ("yieldQty" > 0);
ALTER TABLE "RecipeItem" ADD CONSTRAINT "RecipeItem_quantity_positivo" CHECK ("quantity" > 0);

-- Ventas
ALTER TABLE "Sale"     ADD CONSTRAINT "Sale_total_no_negativo"         CHECK ("total" >= 0);
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_quantity_positivo"     CHECK ("quantity" > 0);
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_unitPrice_no_negativo" CHECK ("unitPrice" >= 0);

-- Compras: una compra RECIBIDA siempre tiene fecha de recepción y una
-- PENDIENTE nunca la tiene.
ALTER TABLE "Purchase"     ADD CONSTRAINT "Purchase_total_no_negativo"        CHECK ("total" >= 0);
ALTER TABLE "Purchase"     ADD CONSTRAINT "Purchase_recepcion_coherente"      CHECK (("status" = 'RECIBIDA') = ("receivedAt" IS NOT NULL));
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_quantity_positivo"    CHECK ("quantity" > 0);
ALTER TABLE "PurchaseItem" ADD CONSTRAINT "PurchaseItem_unitCost_no_negativo" CHECK ("unitCost" >= 0);

-- Usuarios
ALTER TABLE "User" ADD CONSTRAINT "User_intentos_no_negativos" CHECK ("failedLoginAttempts" >= 0);
