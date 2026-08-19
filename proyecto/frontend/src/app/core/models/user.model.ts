export type Role = "ADMIN" | "INVENTARIO" | "CAJERO";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}
