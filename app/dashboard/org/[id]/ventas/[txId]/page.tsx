import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrgView } from "@/lib/org";
import OrgShell from "@/components/OrgShell";
import { PageHead, ErrorBanner, Panel } from "@/components/Page";
import { money } from "@/lib/money";
import {
  numeroFormateado,
  importeEnLetras,
  TIPOS_COMPROBANTE,
  TIPOS_DOC,
} from "@/lib/facturacion/documento";
import { reintentarEmision, enviarComprobantePorCorreo } from "../actions";
import BotonImprimir from "./BotonImprimir";

const ESTADO: Record<string, { label: string; color?: string; ayuda?: string }> = {
  no_aplica: {
    label: "Documento interno",
    ayuda: "Nota de venta y ticket no se envían a SUNAT: no tienen valor tributario.",
  },
  pendiente: {
    label: "Pendiente de envío",
    color: "var(--amber)",
    ayuda: "La venta está registrada. Falta que SUNAT lo reciba — se puede reintentar.",
  },
  enviando: { label: "Enviando…", color: "var(--amber)" },
  aceptado: { label: "Aceptado por SUNAT", color: "var(--profit)" },
  rechazado: {
    label: "Rechazado por SUNAT",
    color: "var(--spark)",
    ayuda: "Hay que corregir los datos y emitir uno nuevo. Este número queda anulado.",
  },
  anulado: { label: "Anulado", color: "var(--spark)" },
};

export default async function ComprobantePage(props: {
  params: Promise<{ id: string; txId: string }>;
  searchParams: Promise<{ error?: string; enviado?: string }>;
}) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const { supabase, user, org, deniedViews } = await requireOrgView(params.id, "ventas");

  const [{ data: tx }, { data: lineas }, { data: organizacion }] = await Promise.all([
    supabase
      .from("transactions")
      .select(
        "id, transaction_date, total, subtotal, tax_total, discount_total, currency, payment_method, document_type, document_series, document_number, customer_name, customer_doc_type, customer_doc_number, customer_address, emision_estado, emision_error, emision_at, cpe_pdf_url, cpe_xml_url, cpe_cdr_url, customers(email), locations(name, address)"
      )
      .eq("id", params.txId)
      .eq("organization_id", params.id)
      .maybeSingle(),
    supabase
      .from("transaction_items")
      .select("id, description, quantity, unit_price, subtotal, tax_amount, discount_amount, products(name, sku)")
      .eq("transaction_id", params.txId),
    supabase
      .from("organizations")
      .select("name, ruc, razon_social, nombre_comercial, domicilio_fiscal")
      .eq("id", params.id)
      .maybeSingle(),
  ]);

  if (!tx || !tx.document_series) notFound();

  const uno = <T,>(v: T[] | T | null | undefined): T | null =>
    Array.isArray(v) ? (v[0] ?? null) : (v ?? null);

  const sede = uno(tx.locations as { name: string; address: string | null }[] | null);
  const emailCliente = uno(tx.customers as { email: string | null }[] | null)?.email ?? "";

  const numero = numeroFormateado(tx.document_series as string, Number(tx.document_number));
  const definicion = TIPOS_COMPROBANTE.find((t) => t.valor === tx.document_type);
  const estado = ESTADO[tx.emision_estado as string] ?? { label: tx.emision_estado as string };
  const moneda = (tx.currency as string) ?? "PEN";

  const docLabel =
    TIPOS_DOC.find((d) => d.valor === tx.customer_doc_type)?.label ?? "Documento";

  const detalle = (lineas ?? []) as Array<{
    id: string;
    description: string | null;
    quantity: number;
    unit_price: number;
    subtotal: number;
    tax_amount: number;
    discount_amount: number | null;
    products: { name: string; sku: string | null }[] | { name: string; sku: string | null } | null;
  }>;

  return (
    <OrgShell
      orgId={params.id}
      orgName={org.name}
      section="ventas"
      email={user.email}
      deniedViews={deniedViews}
    >
      <div className="no-print">
        <PageHead
          title={numero}
          description={`${definicion?.label ?? tx.document_type} · ${estado.label}`}
        />
        <ErrorBanner message={searchParams.error} />

        {searchParams.enviado && (
          <p className="row-s mb-3" style={{ color: "var(--profit)" }}>
            Enviado a {searchParams.enviado}.
          </p>
        )}

        <div className="relative z-10 mb-4 flex flex-wrap gap-2">
          <Link href={`/dashboard/org/${params.id}/ventas`} className="btn-hud no-underline">
            Volver
          </Link>

          <BotonImprimir />

          {tx.cpe_pdf_url && (
            <a
              href={tx.cpe_pdf_url as string}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-hud no-underline"
            >
              PDF de SUNAT
            </a>
          )}
          {tx.cpe_xml_url && (
            <a
              href={tx.cpe_xml_url as string}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-hud no-underline"
            >
              XML
            </a>
          )}
          {tx.cpe_cdr_url && (
            <a
              href={tx.cpe_cdr_url as string}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-hud no-underline"
            >
              CDR
            </a>
          )}

          {["pendiente", "rechazado"].includes(tx.emision_estado as string) && (
            <form action={reintentarEmision.bind(null, params.id, params.txId)}>
              <button type="submit" className="btn-hud btn-hud-primary">
                Reintentar envío a SUNAT
              </button>
            </form>
          )}
        </div>

        {estado.ayuda && (
          <p className="row-s relative z-10 mb-2" style={estado.color ? { color: estado.color } : undefined}>
            {estado.ayuda}
          </p>
        )}
        {tx.emision_error && (
          <p className="row-s relative z-10 mb-4" style={{ color: "var(--spark)" }}>
            {tx.emision_error as string}
          </p>
        )}
      </div>

      {/* ── El comprobante ────────────────────────────────────── */}
      <div className="comprobante relative z-10">
        <header>
          <div>
            <h2>{organizacion?.razon_social || organizacion?.name}</h2>
            {organizacion?.nombre_comercial && <p>{organizacion.nombre_comercial}</p>}
            {organizacion?.domicilio_fiscal && <p>{organizacion.domicilio_fiscal}</p>}
            {sede?.name && <p>{sede.name}{sede.address ? ` — ${sede.address}` : ""}</p>}
          </div>
          <div className="recuadro">
            {organizacion?.ruc ? (
              <p>RUC {organizacion.ruc}</p>
            ) : (
              <p style={{ color: "#b3261e" }}>Falta cargar el RUC del emisor</p>
            )}
            <p className="tipo">{definicion?.label ?? tx.document_type}</p>
            <p className="numero">{numero}</p>
          </div>
        </header>

        <section className="datos">
          <p>
            <span>Fecha</span> {tx.transaction_date as string}
          </p>
          <p>
            <span>Cliente</span> {(tx.customer_name as string) || "Consumidor final"}
          </p>
          {tx.customer_doc_number && (
            <p>
              <span>{docLabel}</span> {tx.customer_doc_number as string}
            </p>
          )}
          {tx.customer_address && (
            <p>
              <span>Dirección</span> {tx.customer_address as string}
            </p>
          )}
          {tx.payment_method && (
            <p>
              <span>Forma de pago</span> {tx.payment_method as string}
            </p>
          )}
        </section>

        <table>
          <thead>
            <tr>
              <th>Descripción</th>
              <th className="num">Cant.</th>
              <th className="num">P. unit.</th>
              <th className="num">Dscto.</th>
              <th className="num">Importe</th>
            </tr>
          </thead>
          <tbody>
            {detalle.map((l) => {
              const prod = uno(l.products);
              const importe = Number(l.subtotal) + Number(l.tax_amount);
              return (
                <tr key={l.id}>
                  <td>
                    {prod?.name ?? l.description ?? "Producto"}
                    {prod?.sku ? <span className="sku"> · {prod.sku}</span> : null}
                  </td>
                  <td className="num">{Number(l.quantity)}</td>
                  <td className="num">{money(Number(l.unit_price), moneda)}</td>
                  <td className="num">
                    {Number(l.discount_amount) > 0 ? money(Number(l.discount_amount), moneda) : "—"}
                  </td>
                  <td className="num">{money(importe, moneda)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <section className="totales">
          {Number(tx.discount_total) > 0 && (
            <p>
              <span>Descuentos</span> {money(Number(tx.discount_total), moneda)}
            </p>
          )}
          <p>
            <span>Op. gravada</span> {money(Number(tx.subtotal ?? 0), moneda)}
          </p>
          <p>
            <span>IGV (18%)</span> {money(Number(tx.tax_total ?? 0), moneda)}
          </p>
          <p className="total">
            <span>Total</span> {money(Number(tx.total ?? 0), moneda)}
          </p>
        </section>

        {/* Obligatorio en todo comprobante peruano. */}
        <p className="letras">{importeEnLetras(Number(tx.total ?? 0), moneda === "USD" ? "DÓLARES AMERICANOS" : "SOLES")}</p>

        {definicion?.electronico ? (
          <p className="pie">
            Representación impresa del comprobante electrónico.
            {tx.emision_estado === "aceptado"
              ? " Aceptado por SUNAT."
              : " Pendiente de aceptación por SUNAT."}
          </p>
        ) : (
          <p className="pie">Documento interno sin valor tributario.</p>
        )}
      </div>

      {/* ── Enviar ────────────────────────────────────────────── */}
      <div className="no-print mt-4">
        <Panel title="Enviar por correo" icon="send">
          <form
            action={enviarComprobantePorCorreo.bind(null, params.id, params.txId)}
            className="relative z-10 flex flex-wrap items-end gap-2"
          >
            <div className="flex min-w-[240px] flex-1 flex-col gap-1.5">
              <label className="label" htmlFor="f-email">
                Correo del cliente
              </label>
              <input
                id="f-email"
                name="email"
                type="email"
                required
                defaultValue={emailCliente}
                placeholder="cliente@correo.com"
              />
            </div>
            <button type="submit" className="btn-hud btn-hud-primary">
              Enviar
            </button>
          </form>
          <p className="row-s relative z-10 mt-2">
            Sale desde tu cuenta de Google conectada, para que al cliente le llegue
            del negocio y no de un remitente genérico.
          </p>
        </Panel>
      </div>
    </OrgShell>
  );
}
