import type { AgentContext, Role } from "./types";

// Capa extra explícita de "validar permisos" (paso 3 de la sección 37).
// La RLS (Paso 5) ya es la barrera real de seguridad — esto es
// defensa adicional, no un reemplazo.
export async function assertRole(context: AgentContext, allowed: Role[]) {
  const { data } = await context.supabase
    .from("organization_members")
    .select("role")
    .eq("organization_id", context.organizationId)
    .eq("user_id", context.userId)
    .single();

  if (!data || !allowed.includes(data.role as Role)) {
    throw new Error("No autorizado para esta acción en esta organización");
  }
}

const ALL_ROLES: Role[] = [
  "owner",
  "admin",
  "manager",
  "accountant",
  "employee",
  "viewer",
];

export const WRITE_ROLES: Role[] = ALL_ROLES.filter((r) => r !== "viewer");
export const READ_ROLES: Role[] = ALL_ROLES;
