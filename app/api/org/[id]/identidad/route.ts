/**
 * Consulta de DNI / RUC para el formulario de venta.
 *
 * Existe como ruta y no como server action porque el mostrador la usa
 * mientras escribe: se teclea el DNI, se sale del campo y el nombre
 * aparece solo. Eso es un fetch desde el cliente.
 *
 * El token del proveedor no sale nunca del servidor.
 */
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consultarIdentidad } from "@/lib/facturacion/identidad";
import type { TipoDoc } from "@/lib/facturacion/documento";

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  const { id: orgId } = await props.params;
  const q = request.nextUrl.searchParams;

  const supabase = await createClient();

  // Se exige sesión y membresía: la consulta al proveedor se cobra por
  // uso, así que este endpoint no puede quedar abierto.
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) {
    return NextResponse.json({ ok: false, motivo: "Sesión vencida." }, { status: 401 });
  }

  const { data: membresia } = await supabase
    .from("organization_members")
    .select("id")
    .eq("organization_id", orgId)
    .eq("user_id", claims.claims.sub)
    .maybeSingle();

  if (!membresia) {
    return NextResponse.json({ ok: false, motivo: "Sin acceso." }, { status: 403 });
  }

  const tipo = (q.get("tipo") ?? "dni") as TipoDoc;
  const numero = q.get("numero") ?? "";

  // Antes de salir a la red se busca en los clientes del negocio: si
  // ya se le vendió a esta persona, el dato está adentro y la consulta
  // (que se paga) no hace falta.
  const { data: conocido } = await supabase
    .from("customers")
    .select("id, name, doc_type, doc_number, address, email")
    .eq("organization_id", orgId)
    .eq("doc_number", numero.trim())
    .maybeSingle();

  if (conocido?.name) {
    return NextResponse.json({
      ok: true,
      fuente: "cliente_existente",
      identidad: {
        tipo: conocido.doc_type ?? tipo,
        numero: conocido.doc_number,
        nombre: conocido.name,
        direccion: conocido.address,
      },
      customer_id: conocido.id,
      email: conocido.email,
    });
  }

  const resultado = await consultarIdentidad(tipo, numero);

  return NextResponse.json(
    resultado.ok
      ? { ok: true, fuente: "proveedor", identidad: resultado.identidad }
      : { ok: false, motivo: resultado.motivo, sinProveedor: resultado.sinProveedor ?? false },
    // Un "no encontrado" no es un error del servidor: el formulario lo
    // muestra y deja seguir a mano.
    { status: 200 }
  );
}
