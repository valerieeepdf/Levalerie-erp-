-- Usuario de la base de datos con MÍNIMO PRIVILEGIO para el backend.
--
-- El backend ya no se conecta con el dueño de la base (que puede crear, cambiar
-- y borrar tablas), sino con levalerie_app, que solo puede hacer lo que el
-- código realmente hace. Las migraciones se siguen corriendo con el dueño
-- (DIRECT_URL en schema.prisma).
--
-- Lo corre el dueño de la base. Se puede correr varias veces.
-- La contraseña NO va aquí: se asigna aparte con
--   ALTER ROLE levalerie_app PASSWORD '...';
-- y se guarda solo en backend/.env (DATABASE_URL).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'levalerie_app') THEN
    CREATE ROLE levalerie_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

-- Se parte de cero
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM levalerie_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM levalerie_app;
REVOKE CREATE ON SCHEMA public FROM levalerie_app;
GRANT USAGE ON SCHEMA public TO levalerie_app;

-- Lectura de las tablas del sistema (no de la tabla de migraciones)
GRANT SELECT ON "User", "RefreshToken", "PasswordResetToken", "Category", "Supplier",
  "Insumo", "Product", "Recipe", "RecipeItem", "Sale", "SaleItem", "Purchase",
  "PurchaseItem", "AuditLog" TO levalerie_app;

-- Catálogos y usuarios: se crean y se editan (la baja es lógica, active = false).
GRANT INSERT, UPDATE ON "User", "Category", "Supplier", "Insumo", "Product", "Recipe" TO levalerie_app;

-- Sesiones y recuperación de contraseña: se crean y se revocan, no se borran.
GRANT INSERT, UPDATE ON "RefreshToken", "PasswordResetToken" TO levalerie_app;

-- Insumos de una receta: al editar la receta se reemplazan.
GRANT INSERT, DELETE ON "RecipeItem" TO levalerie_app;

-- Ventas: solo se registran. Nadie (ni la app) puede cambiar ni borrar una venta.
GRANT INSERT ON "Sale", "SaleItem" TO levalerie_app;

-- Compras: se registran y se marcan como recibidas.
GRANT INSERT, UPDATE ON "Purchase" TO levalerie_app;
GRANT INSERT ON "PurchaseItem" TO levalerie_app;

-- Bitácora: solo se agrega. No se puede modificar ni borrar (SEC21).
GRANT INSERT ON "AuditLog" TO levalerie_app;

-- Números de ticket y de folio (autoincrement)
GRANT USAGE, SELECT ON SEQUENCE "Sale_ticketNo_seq", "Purchase_folio_seq" TO levalerie_app;
