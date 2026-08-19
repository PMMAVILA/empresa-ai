import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import SettingsTabs from "@/components/SettingsTabs";
import { PageHead, Panel, Empty } from "@/components/Page";

export default async function AuditPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "audit");

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("id, entity_type, entity_id, action, old_data, new_data, created_at, profiles(email, full_name)")
    .eq("organization_id", params.id)
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="audit" email={user.email} deniedViews={deniedViews}>
      <PageHead title="AUDITORÍA" description="Quién cambió qué, y cuándo." />
      <SettingsTabs orgId={params.id} active="audit" deniedViews={deniedViews} />

      <Panel title={`${logs?.length ?? 0} eventos`} icon="shield">
        {logs && logs.length > 0 ? (
          <div className="relative z-10 flex flex-col gap-1">
            {logs.map((l: any) => (
              <details key={l.id} className="row block">
                <summary className="cursor-pointer list-none">
                  <span className="row-t mono text-xs" style={{ color: "var(--amber)" }}>
                    {l.entity_type} · {l.action}
                  </span>
                  <span className="row-s">
                    {l.profiles?.full_name || l.profiles?.email || "sistema"} ·{" "}
                    {new Date(l.created_at).toLocaleString("es-PE")}
                  </span>
                </summary>
                <pre
                  className="mono mt-2 overflow-x-auto rounded-md border p-2 text-[11px]"
                  style={{ background: "rgba(0,0,0,.4)", color: "var(--ink-2)" }}
                >
                  {JSON.stringify({ antes: l.old_data, después: l.new_data }, null, 2)}
                </pre>
              </details>
            ))}
          </div>
        ) : (
          <Empty>Sin actividad registrada todavía.</Empty>
        )}
      </Panel>
    </OrgShell>
  );
}
