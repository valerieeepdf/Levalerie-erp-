export type Role = "ADMIN" | "INVENTARIO" | "CAJERO";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface ManagedUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  active: boolean;
  lockedUntil: string | null;
  createdAt: string;
}
