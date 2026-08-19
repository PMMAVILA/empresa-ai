import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import { Icon } from "@/components/Icon";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { addMember, removeMember, leaveAsAdmin } from "../../actions";

const ROLES = ["admin", "manager", "accountant", "employee", "viewer"];

/**
 * Equipo de la organización.
 *
 * Antes vivía dentro de un widget del Núcleo: el único lugar de
 * configuración que ni siquiera estaba en el riel. Ahora es una
 * pestaña más de Configuración, y el widget del Núcleo quedó como
 * vista de sólo lectura que enlaza acá.
 */
export default async function TeamPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "settings");

  const [{ data: members }, { data: locations }] = await Promise.all([
    supabase
      .from("organization_members")
      .select("id, role, user_id, agent_code, profiles(email, full_name)")
      .eq("organization_id", params.id),
    supabase.from("locations").select("id, name").eq("organization_id", params.id),
  ]);

  const { data: isPlatformAdmin } = await supabase.rpc("am_i_platform_admin");
  const isAdminVisiting =
    !!isPlatformAdmin && (members ?? []).some((m: any) => m.user_id === user.sub);

  const isAdmin = (members ?? []).some(
    (m: any) => m.user_id === user.sub && ["owner", "admin"].includes(m.role)
  );
  // Pedido explícito del usuario: dueño/a y manager pueden sacar
  // gente de su propio equipo (no cualquier "admin").
  const canRemoveMembers = (members ?? []).some(
    (m: any) => m.user_id === user.sub && ["owner", "manager"].includes(m.role)
  );

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="settings"
      email={user.email}
      deniedViews={deniedViews}
    >
      <PageHead title="EQUIPO" description="Quién entra a este negocio, y con qué permisos." />
      <SettingsTabs orgId={params.id} active="team" deniedViews={deniedViews} />
      <ErrorBanner message={searchParams.error} />

      <Panel title={`${(members ?? []).length} personas`} icon="users">
        <div className="rows relative z-10">
          {(members ?? []).map((m: any) => (
            <div key={m.id} className="row">
              <div className="row-main">
                <div className="row-t">
                  {m.profiles?.full_name || m.profiles?.email || "Miembro sin perfil visible"}
                </div>
                {m.agent_code && <div className="row-s">{m.agent_code}</div>}
              </div>
              <div className="row-v cool">{m.role}</div>
              {canRemoveMembers && (
                <DeleteButton
                  action={removeMember.bind(null, params.id, m.user_id)}
                  confirmText={`¿Sacar a ${m.profiles?.full_name || m.profiles?.email || "esta persona"} del equipo?`}
                  label="Sacar"
                  compact
                />
              )}
            </div>
          ))}
        </div>
      </Panel>

      {isAdmin && (
        <Panel title="Sumar a alguien" icon="users">
          <form action={addMember.bind(null, params.id)} className="relative z-10 flex flex-col gap-2">
            <label className="label" htmlFor="member-email">
              Tiene que tener una cuenta ya creada
            </label>
            <input
              id="member-email"
              name="email"
              type="email"
              placeholder="persona@empresa.com"
              required
              autoComplete="email"
              className="min-h-[44px] text-sm"
            />
            <select name="role" className="min-h-[44px] text-sm" aria-label="Rol">
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {(locations ?? []).length > 0 && (
              <select
                name="location_id"
                className="min-h-[44px] text-sm"
                aria-label="Sede"
                defaultValue=""
              >
                <option value="">Sin sede asignada</option>
                {(locations ?? []).map((l: any) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}
            <button type="submit" className="btn-hud btn-hud-primary">
              <Icon name="users" size={15} />
              Agregar
            </button>
          </form>
        </Panel>
      )}

      {isAdminVisiting && (
        <Panel title="Control maestro" icon="shield">
          <form action={leaveAsAdmin.bind(null, params.id)} className="relative z-10">
            <button type="submit" className="btn-hud w-full">
              Salir (estaba viendo por dentro como control maestro)
            </button>
          </form>
        </Panel>
      )}
    </OrgShell>
  );
}
