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
  /** Celular en E.164 para recuperar la contraseña por SMS. */
  phone: string | null;
  active: boolean;
  lockedUntil: string | null;
  createdAt: string;
}
