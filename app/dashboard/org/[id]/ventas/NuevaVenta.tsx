"use client";

import { useState } from "react";
import { emitirVenta } from "./actions";
import {
  TIPOS_COMPROBANTE,
  TIPOS_DOC,
  problemasDelComprobante,
  TOPE_BOLETA_SIN_DOCUMENTO,
  type TipoComprobante,
  type TipoDoc,
} from "@/lib/facturacion/documento";

type Opcion = { id: string; name: string };
type Producto = { id: string; name: string; price: number | null };
type Serie = { id: string; serie: string; document_type: string; correlativo: number };

type Linea = { id: number; product_id: string; descripcion: string; cantidad: string; precio: string };

const soles = (n: number) =>
  new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(n);

/**
 * El mostrador.
 *
 * A diferencia del formulario de transacciones —que es un asiento
 * contable con un desplegable de comprobante encima— acá el tipo de
 * comprobante se elige PRIMERO, porque es lo que decide qué datos son
 * obligatorios. Es el orden que usan Nubefact, Bsale y Alegra, y es
 * el orden en que pasan las cosas en una caja.
 */
export default function NuevaVenta({
  orgId,
  productos,
  locations,
  series,
}: {
  orgId: string;
  productos: Producto[];
  locations: Opcion[];
  series: Serie[];
}) {
  const [tipo, setTipo] = useState<TipoComprobante>("boleta");
  const [docTipo, setDocTipo] = useState<TipoDoc>("sin_documento");
  const [docNumero, setDocNumero] = useState("");
  const [nombre, setNombre] = useState("");
  const [direccion, setDireccion] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [avisoBusqueda, setAvisoBusqueda] = useState<string | null>(null);

  const [lineas, setLineas] = useState<Linea[]>([
    { id: 0, product_id: "", descripcion: "", cantidad: "1", precio: "" },
  ]);
  const [proximoId, setProximoId] = useState(1);

  const definicion = TIPOS_COMPROBANTE.find((t) => t.valor === tipo)!;
  const seriesDelTipo = series.filter((s) => s.document_type === tipo);

  const total =
    Math.round(
      lineas.reduce((a, l) => a + (Number(l.cantidad) || 0) * (Number(l.precio) || 0), 0) * 100
    ) / 100;

  // Las mismas reglas que corre el servidor, acá para avisar antes de
  // enviar. La validación real está en la acción — esto es cortesía,
  // no seguridad.
  const problemas = problemasDelComprobante(
    tipo,
    { tipo_doc: docTipo, numero_doc: docNumero, nombre },
    total
  );

  /** Al salir del campo de documento se busca el nombre. Primero entre
   *  los clientes del negocio, después en RENIEC/SUNAT. */
  async function buscarIdentidad() {
    const numero = docNumero.trim();
    if (!numero || (docTipo !== "dni" && docTipo !== "ruc")) return;

    setBuscando(true);
    setAvisoBusqueda(null);
    try {
      const r = await fetch(
        `/api/org/${orgId}/identidad?tipo=${docTipo}&numero=${encodeURIComponent(numero)}`
      );
      const datos = await r.json();

      if (datos.ok) {
        setNombre(datos.identidad.nombre ?? "");
        setDireccion(datos.identidad.direccion ?? "");
        setCustomerId(datos.customer_id ?? "");
        setAvisoBusqueda(
          datos.fuente === "cliente_existente" ? "Ya es cliente del negocio." : null
        );
      } else {
        setAvisoBusqueda(datos.motivo ?? "No se pudo consultar.");
      }
    } catch {
      setAvisoBusqueda("No se pudo consultar. Escribí el nombre a mano.");
    } finally {
      setBuscando(false);
    }
  }

  const actualizar = (id: number, campo: keyof Linea, valor: string) =>
    setLineas((ls) => ls.map((l) => (l.id === id ? { ...l, [campo]: valor } : l)));

  /** Al elegir un producto se trae su precio: nadie lo tipea. */
  function elegirProducto(id: number, productId: string) {
    const p = productos.find((x) => x.id === productId);
    setLineas((ls) =>
      ls.map((l) =>
        l.id === id
          ? { ...l, product_id: productId, precio: p?.price != null ? String(p.price) : l.precio }
          : l
      )
    );
  }

  const necesitaComprador =
    tipo === "factura" || (tipo === "boleta" && total > TOPE_BOLETA_SIN_DOCUMENTO);

  return (
    <form action={emitirVenta.bind(null, orgId)} className="relative z-10 flex flex-col gap-4">
      {/* ── Qué se emite ─────────────────────────────────────── */}
      <div className="flex flex-col gap-1.5">
        <span className="label">Comprobante</span>
        <div className="tabs">
          {TIPOS_COMPROBANTE.map((t) => (
            <button
              key={t.valor}
              type="button"
              className="tab"
              aria-current={tipo === t.valor ? "page" : undefined}
              onClick={() => {
                setTipo(t.valor);
                // Una factura sin RUC no existe: se cambia solo para
                // no dejar el formulario en un estado imposible.
                if (t.valor === "factura") setDocTipo("ruc");
                else if (docTipo === "ruc") setDocTipo("dni");
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <span className="row-s">{definicion.ayuda}</span>
        <input type="hidden" name="document_type" value={tipo} />
      </div>

      {seriesDelTipo.length === 0 ? (
        <p className="row-s" style={{ color: "var(--spark)" }}>
          No hay ninguna serie de {definicion.label.toLowerCase()} configurada. Creala en
          la pestaña Series antes de emitir.
        </p>
      ) : (
        <div className="flex flex-col gap-1.5">
          <label className="label" htmlFor="f-serie">
            Serie
          </label>
          <select id="f-serie" name="serie_id" required>
            {seriesDelTipo.map((s) => (
              <option key={s.id} value={s.id}>
                {s.serie} — próximo {String(s.correlativo + 1).padStart(8, "0")}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* ── A quién ──────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 rounded border p-3" style={{ borderColor: "var(--line)" }}>
        <p className="label">
          Cliente{" "}
          {!necesitaComprador && (
            <span style={{ color: "var(--ink-3)", textTransform: "none" }}>· opcional</span>
          )}
        </p>

        <div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_auto] gap-2">
          <select
            name="doc_type"
            value={docTipo}
            onChange={(e) => setDocTipo(e.target.value as TipoDoc)}
            aria-label="Tipo de documento"
          >
            {TIPOS_DOC.filter((d) => tipo !== "factura" || d.valor === "ruc").map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.label}
              </option>
            ))}
          </select>

          <input
            name="doc_number"
            value={docNumero}
            onChange={(e) => setDocNumero(e.target.value)}
            onBlur={buscarIdentidad}
            placeholder={docTipo === "ruc" ? "20100070970" : "12345678"}
            inputMode="numeric"
            disabled={docTipo === "sin_documento"}
            aria-label="Número de documento"
          />

          <button
            type="button"
            className="btn-hud"
            onClick={buscarIdentidad}
            disabled={buscando || docTipo === "sin_documento" || !docNumero.trim()}
          >
            {buscando ? "Buscando…" : "Buscar"}
          </button>
        </div>

        {avisoBusqueda && <p className="row-s">{avisoBusqueda}</p>}

        <input
          name="customer_name"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder={tipo === "factura" ? "Razón social" : "Nombre del cliente"}
          aria-label="Nombre o razón social"
        />
        <input
          name="customer_address"
          value={direccion}
          onChange={(e) => setDireccion(e.target.value)}
          placeholder="Dirección (opcional)"
          aria-label="Dirección"
        />
        <input type="hidden" name="customer_id" value={customerId} />
      </div>

      {/* ── Qué se vende ─────────────────────────────────────── */}
      <div className="flex flex-col gap-2">
        <p className="label">Detalle</p>
        {lineas.map((l) => (
          <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_70px_100px_auto] items-center gap-2">
            <select
              name="product_id"
              value={l.product_id}
              onChange={(e) => elegirProducto(l.id, e.target.value)}
              aria-label="Producto"
            >
              <option value="">-- sin producto --</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              name="quantity"
              type="number"
              step="0.01"
              min="0"
              value={l.cantidad}
              onChange={(e) => actualizar(l.id, "cantidad", e.target.value)}
              aria-label="Cantidad"
            />
            <input
              name="unit_price"
              type="number"
              step="0.01"
              min="0"
              value={l.precio}
              onChange={(e) => actualizar(l.id, "precio", e.target.value)}
              placeholder="Precio"
              aria-label="Precio unitario"
            />
            {/* La descripción viaja siempre para que los índices de
                los campos repetidos no se desalineen en el servidor. */}
            <input type="hidden" name="item_description" value={l.descripcion} />
            <button
              type="button"
              className="btn-hud"
              onClick={() => setLineas((ls) => (ls.length > 1 ? ls.filter((x) => x.id !== l.id) : ls))}
              disabled={lineas.length === 1}
              aria-label="Quitar línea"
            >
              ✕
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn-hud self-start"
          onClick={() => {
            setLineas([...lineas, { id: proximoId, product_id: "", descripcion: "", cantidad: "1", precio: "" }]);
            setProximoId(proximoId + 1);
          }}
        >
          + Agregar línea
        </button>
      </div>

      {/* ── Cómo se cobra ────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3">
        <select name="payment_method" defaultValue="efectivo" aria-label="Forma de pago">
          <option value="efectivo">Efectivo</option>
          <option value="yape">Yape</option>
          <option value="plin">Plin</option>
          <option value="tarjeta">Tarjeta</option>
          <option value="transferencia">Transferencia</option>
        </select>
        <input
          name="transaction_date"
          type="date"
          defaultValue={new Date().toISOString().slice(0, 10)}
          required
          aria-label="Fecha"
        />
      </div>

      {locations.length > 0 && (
        <select name="location_id" defaultValue="" aria-label="Sede">
          <option value="">-- sede (opcional) --</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      )}

      <input name="campaign_code" placeholder="Código de campaña (opcional)" className="uppercase" />

      {/* ── El total ─────────────────────────────────────────── */}
      <div className="flex items-baseline justify-between border-t pt-3" style={{ borderColor: "var(--line)" }}>
        <span className="label">Total con IGV</span>
        <span className="kpi">{soles(total)}</span>
      </div>

      {problemas.length > 0 && (
        <div className="flex flex-col gap-1">
          {problemas.map((p, i) => (
            <p key={i} className="text-sm" style={{ color: "var(--spark)" }}>
              · {p}
            </p>
          ))}
        </div>
      )}

      <button
        type="submit"
        className="btn-hud btn-hud-primary"
        disabled={problemas.length > 0 || seriesDelTipo.length === 0}
      >
        Emitir {definicion.label.toLowerCase()}
      </button>
    </form>
  );
}
