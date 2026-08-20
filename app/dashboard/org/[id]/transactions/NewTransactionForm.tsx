"use client";

import { useState } from "react";
import { createTransaction } from "./actions";

type Option = { id: string; name: string };

export default function NewTransactionForm({
  orgId,
  customers,
  suppliers,
  products,
  locations = [],
}: {
  orgId: string;
  customers: Option[];
  suppliers: Option[];
  products: Option[];
  locations?: Option[];
}) {
  const [type, setType] = useState<"income" | "expense">("expense");
  const [rows, setRows] = useState<number[]>([0]);
  const [nextRowId, setNextRowId] = useState(1);

  return (
    <form
      action={createTransaction.bind(null, orgId)}
      className="flex flex-col gap-2 border-t pt-3 mt-2"
    >
      <div className="flex gap-3 text-sm">
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name="type"
            value="expense"
            checked={type === "expense"}
            onChange={() => setType("expense")}
          />
          Egreso
        </label>
        <label className="flex items-center gap-1">
          <input
            type="radio"
            name="type"
            value="income"
            checked={type === "income"}
            onChange={() => setType("income")}
          />
          Ingreso
        </label>
      </div>

      {type === "expense" ? (
        <select name="supplier_id" className="border rounded px-3 py-2 text-sm">
          <option value="">-- proveedor (opcional) --</option>
          {suppliers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      ) : (
        <select name="customer_id" className="border rounded px-3 py-2 text-sm">
          <option value="">-- cliente (opcional) --</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}

      {locations.length > 0 && (
        <select name="location_id" className="border rounded px-3 py-2 text-sm">
          <option value="">-- sede (opcional) --</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
            </option>
          ))}
        </select>
      )}

      <input
        name="transaction_date"
        type="date"
        required
        className="border rounded px-3 py-2 text-sm"
      />
      <input
        name="description"
        placeholder="Descripción"
        className="border rounded px-3 py-2 text-sm"
      />

      {/* Bloque A: lo que convierte un apunte en una venta. Sólo tiene
          sentido para ingresos — a un gasto propio no se le emite
          comprobante ni se le elige forma de cobro. */}
      {type === "income" && (
        <div className="flex flex-col gap-2 rounded border p-2">
          <p className="text-xs text-gray-500">Venta</p>
          <div className="grid grid-cols-2 gap-2">
            <select name="payment_method" className="border rounded px-2 py-1 text-sm" defaultValue="">
              <option value="">Forma de pago</option>
              <option value="efectivo">Efectivo</option>
              <option value="yape">Yape</option>
              <option value="plin">Plin</option>
              <option value="transferencia">Transferencia</option>
              <option value="tarjeta">Tarjeta</option>
            </select>
            <select name="document_type" className="border rounded px-2 py-1 text-sm" defaultValue="">
              <option value="">Sin comprobante</option>
              <option value="boleta">Boleta</option>
              <option value="factura">Factura</option>
              <option value="nota_venta">Nota de venta</option>
              <option value="ticket">Ticket</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-gray-500">
            <input type="checkbox" name="con_igv" value="1" defaultChecked />
            Los precios ya incluyen IGV (18%)
          </label>
          {/* Bloque B: las campañas abiertas se aplican solas; acá se
              dicta el código de las que lo exigen (el del encargado de
              la tienda o el que trajo el cliente). */}
          <input
            name="campaign_code"
            placeholder="Código de campaña (opcional)"
            className="border rounded px-2 py-1 text-sm uppercase"
          />
        </div>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-xs text-gray-500">Líneas</p>
        {rows.map((rowId) => (
          <div key={rowId} className="flex flex-col gap-1 border rounded p-2">
            <select name="product_id" className="border rounded px-2 py-1 text-sm">
              <option value="">-- sin producto --</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              name="item_description"
              placeholder="Descripción de la línea"
              className="border rounded px-2 py-1 text-sm"
            />
            <div className="flex gap-2">
              <input
                name="quantity"
                type="number"
                step="0.01"
                placeholder="Cantidad"
                defaultValue={1}
                className="border rounded px-2 py-1 text-sm flex-1"
              />
              <input
                name="unit_price"
                type="number"
                step="0.01"
                placeholder="Precio unitario"
                defaultValue={0}
                className="border rounded px-2 py-1 text-sm flex-1"
              />
            </div>
            {rows.length > 1 && (
              <button
                type="button"
                onClick={() => setRows(rows.filter((id) => id !== rowId))}
                className="text-xs text-red-600 self-start"
              >
                Quitar línea
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => {
            setRows([...rows, nextRowId]);
            setNextRowId(nextRowId + 1);
          }}
          className="text-xs underline self-start"
        >
          + Agregar línea
        </button>
      </div>

      <button
        type="submit"
        className="bg-black text-white rounded px-3 py-2 text-sm mt-2"
      >
        Crear transacción
      </button>
    </form>
  );
}
