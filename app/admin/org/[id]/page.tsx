import Link from "next/link";
import AdminShell from "@/components/AdminShell";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import Field from "@/components/Field";
import { requirePlatformAdmin } from "@/lib/admin";
import { DeleteButton } from "@/components/DeleteButton";
import ViewPermissionsEditor from "@/components/ViewPermissionsEditor";
import UserViewOverridesEditor, { type OverrideMember } from "@/components/UserViewOverridesEditor";
import { PLAN_LABELS, type Plan } from "@/lib/freemium/limits";
import {
  updateOrgPlanAsAdmin,
  removeMemberAsAdmin,
  restoreOrgFromDetail,
  deleteOrgFromDetail,
  hardDeleteOrgFromDetail,
  joinOrgFromDetail,
  setViewPermissionAsAdmin,
  setUserViewOverrideAsAdmin,
} from "./actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Dueño/a",
  admin: "Admin",
  manager: "Manager",
  accountant: "Contador/a",
  employee: "Empleado/a",
  viewer: "Solo lectura",
};

export default async function AdminOrgDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; q?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const { supabase } = await requirePlatformAdmin();

  // admin_list_organizations() ya bypasea RLS (security definer) —
  // se filtra acá porque no hace falta otra RPC solo para traer una.
  const { data: orgs } = await supabase.rpc("admin_list_organizations");
  const org = (orgs ?? []).find((o: any) => o.id === params.id);

  if (!org) {
    return (
      <AdminShell active="orgs">
        <Link href="/admin" className="row-s no-underline">
          ← Organizaciones
        </Link>
        <Empty>Esa organización no existe.</Empty>
      </AdminShell>
    );
  }

  const [{ data: members }, { data: deniedRows }, { data: overrideRows }] = await Promise.all([
    supabase.rpc("admin_list_members", { org_id: params.id }),
    supabase.rpc("admin_list_view_permissions", { org_id: params.id }),
    supabase.rpc("admin_list_view_user_overrides", { org_id: params.id }),
  ]);
  const denied = new Set<string>((deniedRows ?? []).map((d: any) => `${d.role}:${d.view_key}`));

  // Control maestro — Parte C: excepciones por usuario.
  const q = (searchParams.q ?? "").trim().toLowerCase();
  const roleDenied: Record<string, Set<string>> = {};
  for (const d of deniedRows ?? []) {
    (roleDenied[d.role] ??= new Set()).add(d.view_key);
  }
  const overrides = new Map<string, boolean>();
  for (const o of overrideRows ?? []) {
    overrides.set(`${o.user_id}:${o.view_key}`, o.allowed);
  }
  const overrideMembers: OverrideMember[] = (members ?? [])
    .filter((m: any) => m.role !== "owner")
    .map((m: any) => ({
      user_id: m.user_id,
      role: m.role,
      agent_code: m.agent_code,
      full_name: m.full_name,
      email: m.email,
    }))
    .filter(
      (m: OverrideMember) =>
        !q ||
        m.full_name?.toLowerCase().includes(q) ||
        m.email?.toLowerCase().includes(q) ||
        m.agent_code?.toLowerCase().includes(q)
    );

  return (
    <AdminShell active="orgs">
      <Link href="/admin" className="row-s no-underline">
        ← Organizaciones
      </Link>
      <PageHead
        title={org.name}
        description={
          (org.business_type ?? "sin rubro") + (org.deleted_at ? " · eliminada" : "")
        }
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <Panel title="Plan contratado" icon="layout">
            <form
              action={updateOrgPlanAsAdmin.bind(null, org.id)}
              className="relative z-10 flex flex-col gap-3"
            >
              <Field
                label="Plan"
                name="plan"
                defaultValue={org.plan}
                options={(Object.keys(PLAN_LABELS) as Plan[]).map((p) => ({
                  value: p,
                  label: PLAN_LABELS[p],
                }))}
              />
              <button type="submit" className="btn-hud btn-hud-primary mt-1">
                Guardar plan
              </button>
            </form>
          </Panel>

          <Panel title={`Equipo (${(members ?? []).length})`} icon="users">
            <div className="relative z-10 rows">
              {(members ?? []).map((m: any) => (
                <div key={m.member_id} className="row">
                  <div className="row-main">
                    <div className="row-t">{m.full_name || m.email}</div>
                    <div className="row-s">
                      {m.email} · {ROLE_LABELS[m.role] ?? m.role}
                      {m.agent_code ? ` · ${m.agent_code}` : ""}
                    </div>
                  </div>
                  <DeleteButton
                    action={removeMemberAsAdmin.bind(null, org.id, m.user_id)}
                    confirmText={`¿Sacar a ${m.full_name || m.email} de "${org.name}"?`}
                    label="Sacar"
                    compact
                  />
                </div>
              ))}
              {(members ?? []).length === 0 && <Empty>Sin miembros todavía.</Empty>}
            </div>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          {/* "Ver por dentro" funciona también en organizaciones dadas
              de baja (pedido del usuario) — sirve para inspeccionar
              los datos antes de decidir restaurar o eliminar
              permanentemente. Solo se restringe la matriz de vistas y
              las excepciones por usuario a organizaciones activas: no
              tiene sentido editar permisos de algo archivado. */}
          <form action={joinOrgFromDetail.bind(null, org.id)} className="relative z-10">
            <button type="submit" className="btn-hud w-full">
              Ver por dentro (unirme como viewer)
            </button>
          </form>

          {!org.deleted_at && (
            <>
              <Panel title="Vistas aprobadas por rol" icon="layout">
                <p className="row-s relative z-10 mb-2">
                  Tildado = puede ver esa sección. El owner siempre ve todo.
                </p>
                <ViewPermissionsEditor
                  denied={denied}
                  action={setViewPermissionAsAdmin.bind(null, org.id)}
                />
              </Panel>

              <Panel title="Excepciones por usuario" icon="users">
                <p className="row-s relative z-10 mb-2">
                  Buscá a una persona por nombre, email o código de agente y
                  ajustale vistas sin tocar a nadie más de su rol.
                </p>
                <form method="get" className="relative z-10 mb-3 flex gap-2">
                  <input
                    name="q"
                    defaultValue={searchParams.q ?? ""}
                    placeholder="Nombre, email o código (ej. SSI-001)"
                    className="min-h-[40px] flex-1 text-sm"
                  />
                  <button type="submit" className="btn-hud" style={{ minHeight: 40, padding: "0 14px" }}>
                    Buscar
                  </button>
                </form>
                <UserViewOverridesEditor
                  members={overrideMembers}
                  roleDenied={roleDenied}
                  overrides={overrides}
                  action={setUserViewOverrideAsAdmin.bind(null, org.id)}
                />
              </Panel>
            </>
          )}

          <Panel title="Zona de peligro" icon="alert">
            <div className="relative z-10 flex flex-col gap-2">
              {org.deleted_at ? (
                <>
                  <form action={restoreOrgFromDetail.bind(null, org.id)}>
                    <button type="submit" className="btn-hud w-full">
                      Restaurar organización
                    </button>
                  </form>
                  <DeleteButton
                    action={hardDeleteOrgFromDetail.bind(null, org.id)}
                    confirmText={`¿Eliminar PERMANENTEMENTE "${org.name}"? Esto SÍ borra todo de verdad — no se puede deshacer ni restaurar.`}
                    label="Eliminar permanentemente"
                  />
                </>
              ) : (
                <DeleteButton
                  action={deleteOrgFromDetail.bind(null, org.id)}
                  confirmText={`¿Eliminar "${org.name}"? No se pierde información, se puede restaurar acá mismo.`}
                  label="Eliminar organización"
                />
              )}
            </div>
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
