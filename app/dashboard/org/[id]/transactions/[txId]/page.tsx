import { redirect } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import Field from "@/components/Field";
import { PageHead, ErrorBanner, Panel, Empty } from "@/components/Page";
import { DeleteButton } from "@/components/DeleteButton";
import { addPayment, updateTransaction, deleteTransaction, emitirComprobante, consultarComprobante } from "../actions";
import { uploadDocument } from "../../documents/actions";
import { money } from "@/lib/money";

const TIPOS_DOC = [
  { value: "", label: "— tipo —" },
  { value: "invoice", label: "Factura" },
  { value: "receipt", label: "Boleta / Recibo" },
  { value: "other", label: "Otro" },
];

export default async function TransactionDetailPage(
  props: {
    params: Promise<{ id: string; txId: string }>;
    searchParams: Promise<{ error?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "transactions");

  const { data: tx } = await supabase
    .from("transactions")
    .select(
      "id, type, transaction_date, total, currency, description, customers(name), suppliers(name), document_type, document_series, document_number, emision_estado, emision_error, emision_respuesta, cpe_hash, cpe_xml_url, cpe_cdr_url"
    )
    .eq("id", params.txId)
    .single();

  if (!tx) {
    redirect(`/dashboard/org/${params.id}/transactions`);
  }

  const [{ data: items }, { data: payments }, { data: documents }] = await Promise.all([
    supabase
      .from("transaction_items")
      .select("id, description, quantity, unit_price, subtotal, products(name)")
      .eq("transaction_id", params.txId),
    supabase
      .from("payments")
      .select("id, amount, payment_date, method")
      .eq("transaction_id", params.txId)
      .order("payment_date", { ascending: false }),
    supabase
      .from("documents")
      .select("id, file_path, document_type")
      .eq("linked_entity_type", "transaction")
      .eq("linked_entity_id", params.txId),
  ]);

  const documentsWithUrls = await Promise.all(
    (documents ?? []).map(async (d) => {
      const { data: signed } = await supabase.storage
        .from("documents")
        .createSignedUrl(d.file_path, 300);
      return { ...d, signedUrl: signed?.signedUrl ?? null };
    })
  );

  // Facturación electrónica SUNAT (Día 6) — solo factura/boleta pasan
  // por SUNAT; nota_venta/ticket no tienen nada que mostrar acá.
  const esComprobanteElectronico =
    tx.document_type === "factura" || tx.document_type === "boleta";
  const [xmlUrl, cdrUrl] = esComprobanteElectronico
    ? await Promise.all([
        tx.cpe_xml_url
          ? supabase.storage.from("comprobantes").createSignedUrl(tx.cpe_xml_url, 300)
          : Promise.resolve({ data: null }),
        tx.cpe_cdr_url
          ? supabase.storage.from("comprobantes").createSignedUrl(tx.cpe_cdr_url, 300)
          : Promise.resolve({ data: null }),
      ]).then(([x, c]) => [x.data?.signedUrl ?? null, c.data?.signedUrl ?? null])
    : [null, null];

  const ingreso = tx.type === "income";
  const moneda = (tx as any).currency ?? undefined;
  const total = Number(tx.total ?? 0);
  const pagado = (payments ?? []).reduce((a, p) => a + Number(p.amount ?? 0), 0);
  const saldo = total - pagado;
  // Hay filas reales con más pagado que total (saldo negativo): eso es
  // un sobrepago, no una transacción saldada, y merece decirlo.
  const sobrepago = saldo < 0;
  const contraparte =
    (tx as any).customers?.name || (tx as any).suppliers?.name || tx.description || "Sin referencia";

  return (
    <OrgShell orgId={params.id} orgName={org.name} section="transactions" email={user.email} deniedViews={deniedViews}>
      <PageHead
        title={ingreso ? "INGRESO" : "EGRESO"}
        description={`${contraparte} · ${tx.transaction_date}`}
      />
      <ErrorBanner message={searchParams.error} />

      <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Saldo" icon="flow">
          <div className="relative z-10 grid grid-cols-3 gap-3">
            <div>
              <div className="label">Total</div>
              <div className="kpi mt-1">{money(total, moneda)}</div>
            </div>
            <div>
              <div className="label">Pagado</div>
              <div className="kpi mt-1 pos">{money(pagado, moneda)}</div>
            </div>
            <div>
              <div className="label">Saldo</div>
              <div className={`kpi mt-1 ${saldo === 0 ? "pos" : "neg"}`}>
                {money(saldo, moneda)}
              </div>
            </div>
          </div>
          {saldo > 0 && (
            <p className="row-s mt-3">
              {ingreso ? "Falta cobrar" : "Falta pagar"} {money(saldo, moneda)}.
              Registralo abajo cuando entre.
            </p>
          )}
          {sobrepago && (
            <p className="row-s mt-3" style={{ color: "var(--spark)" }}>
              Hay {money(-saldo, moneda)} pagados de más sobre el total.
              Revisá los pagos o el total de la transacción.
            </p>
          )}
        </Panel>

        <Panel title="Editar" icon="file">
          <form
            action={updateTransaction.bind(null, params.id, params.txId)}
            className="relative z-10 flex flex-col gap-3"
          >
            <Field label="Fecha" name="transaction_date" type="date" required defaultValue={tx.transaction_date} />
            <Field label="Descripción" name="description" defaultValue={tx.description} />
            <button type="submit" className="btn-hud btn-hud-primary mt-1">Guardar cambios</button>
          </form>
          <div className="relative z-10 mt-5 border-t pt-4">
            <p className="label mb-2">Zona de riesgo</p>
            <DeleteButton
              action={deleteTransaction.bind(null, params.id, params.txId)}
              confirmText="¿Eliminar esta transacción? También se borran sus líneas y pagos. Esta acción no se puede deshacer."
              label="Eliminar transacción"
            />
          </div>
        </Panel>

        <Panel title={`Líneas · ${items?.length ?? 0}`} icon="box">
          {items && items.length > 0 ? (
            <div className="rows">
              {items.map((it: any) => (
                <div key={it.id} className="row">
                  <div className="row-main">
                    <div className="row-t">{it.products?.name || it.description}</div>
                    <div className="row-s">
                      {it.quantity} × {money(Number(it.unit_price ?? 0), moneda)}
                    </div>
                  </div>
                  <div className="row-v">{money(Number(it.subtotal ?? 0), moneda)}</div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Esta transacción no tiene líneas de detalle.</Empty>
          )}
        </Panel>

        <Panel title={`Pagos · ${payments?.length ?? 0}`} icon="flow">
          {payments && payments.length > 0 ? (
            <div className="rows">
              {payments.map((p) => (
                <div key={p.id} className="row">
                  <div className="row-main">
                    <div className="row-t">{p.method || "Sin método"}</div>
                    <div className="row-s">{p.payment_date}</div>
                  </div>
                  <div className="row-v pos">{money(Number(p.amount ?? 0), moneda)}</div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Sin pagos registrados.</Empty>
          )}

          <form
            action={addPayment.bind(null, params.id, params.txId)}
            className="relative z-10 mt-4 flex flex-col gap-3 border-t pt-4"
          >
            <Field label="Monto" name="amount" type="number" step="0.01" required placeholder="0.00" />
            <Field label="Fecha" name="payment_date" type="date" required />
            <Field label="Método" name="method" placeholder="Efectivo, transferencia…" />
            <button type="submit" className="btn-hud mt-1">Registrar pago</button>
          </form>
        </Panel>

        <Panel title={`Documentos · ${documentsWithUrls.length}`} icon="file">
          {documentsWithUrls.length > 0 ? (
            <div className="rows">
              {documentsWithUrls.map((d) => (
                <div key={d.id} className="row">
                  <div className="row-main">
                    {d.signedUrl ? (
                      <a href={d.signedUrl} target="_blank" rel="noreferrer" className="row-t">
                        {d.document_type || "Documento"}
                      </a>
                    ) : (
                      <div className="row-t">{d.document_type || "Documento"}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Sin documentos vinculados.</Empty>
          )}

          <form
            action={uploadDocument.bind(null, params.id)}
            className="relative z-10 mt-4 flex flex-col gap-3 border-t pt-4"
          >
            <input type="hidden" name="linked_entity_id" value={params.txId} />
            <input
              type="hidden"
              name="return_to"
              value={`/dashboard/org/${params.id}/transactions/${params.txId}`}
            />
            <Field label="Archivo" name="file" type="file" required />
            <Field label="Tipo" name="document_type" options={TIPOS_DOC} />
            <button type="submit" className="btn-hud mt-1">Adjuntar documento</button>
          </form>
        </Panel>

        {esComprobanteElectronico && (
          <Panel title="Comprobante electrónico (SUNAT)" icon="shield">
            <div className="relative z-10 flex flex-col gap-2">
              <div className="row-t">
                {tx.document_series && tx.document_number
                  ? `${tx.document_type === "boleta" ? "Boleta" : "Factura"} ${tx.document_series}-${tx.document_number}`
                  : "Sin serie/número asignados todavía"}
              </div>
              <EstadoComprobante estado={tx.emision_estado} />
              {tx.emision_error && (
                <p className="row-s" style={{ color: "var(--spark)" }}>
                  {tx.emision_error}
                </p>
              )}
              {(xmlUrl || cdrUrl) && (
                <div className="row-s flex gap-3">
                  {xmlUrl && (
                    <a href={xmlUrl} target="_blank" rel="noreferrer">
                      XML firmado
                    </a>
                  )}
                  {cdrUrl && (
                    <a href={cdrUrl} target="_blank" rel="noreferrer">
                      CDR de SUNAT
                    </a>
                  )}
                </div>
              )}
              <div className="mt-2 flex gap-2">
                {(!tx.emision_estado ||
                  tx.emision_estado === "rechazado" ||
                  tx.emision_estado === "enviando") && (
                  <form action={emitirComprobante.bind(null, params.id, params.txId)}>
                    <button type="submit" className="btn-hud btn-hud-primary">
                      {tx.emision_estado ? "Reintentar emisión" : "Emitir a SUNAT"}
                    </button>
                  </form>
                )}
                {tx.emision_estado === "enviando" && (
                  <p className="row-s self-center" style={{ color: "var(--ink-3)" }}>
                    Si quedó así mucho tiempo (por un corte de red), reintentar es seguro.
                  </p>
                )}
                {tx.emision_estado === "pendiente" && (
                  <form action={consultarComprobante.bind(null, params.id, params.txId)}>
                    <button type="submit" className="btn-hud">
                      Consultar estado
                    </button>
                  </form>
                )}
              </div>
            </div>
          </Panel>
        )}
      </div>
    </OrgShell>
  );
}

function EstadoComprobante({ estado }: { estado: string | null }) {
  const labels: Record<string, { texto: string; clase: string }> = {
    aceptado: { texto: "✅ Aceptado por SUNAT", clase: "pos" },
    rechazado: { texto: "❌ Rechazado", clase: "neg" },
    pendiente: { texto: "⏳ Pendiente (en proceso en SUNAT)", clase: "" },
    enviando: { texto: "⏳ Enviando…", clase: "" },
  };
  const info = estado ? labels[estado] : null;

  return (
    <div className={`row-v ${info?.clase ?? ""}`}>
      {info?.texto ?? "Sin emitir todavía"}
    </div>
  );
}
