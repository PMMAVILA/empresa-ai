import Link from "next/link";
import Ambient from "@/components/Ambient";
import { Icon, IconSprite, type IconName } from "@/components/Icon";
import { PLAN_LIMITS, PLAN_LABELS, type Plan } from "@/lib/freemium/limits";

/**
 * Portada pública.
 *
 * Antes eran un título, una frase y dos botones: quien llegaba por un
 * enlace no tenía con qué decidir — no sabía si esto le lleva el
 * inventario, si le arma reportes, ni cuánto cuesta, y la única forma
 * de averiguarlo era crear una cuenta.
 */

const CAPACIDADES: { icon: IconName; titulo: string; texto: string }[] = [
  {
    icon: "mic",
    titulo: "Cargá una venta hablando",
    // Decía "y el stock actualizado", que es falso: el RPC
    // create_transaction no toca `inventory` — ventas e inventario
    // están desacoplados a propósito. El inventario se mueve con
    // record_inventory_movement, que es otra herramienta.
    texto:
      "Decile «vendí dos frascos a 90 soles cada uno» y queda registrado, con el cliente y el total calculado. Sin planillas ni formularios.",
  },
  {
    icon: "trend",
    titulo: "Pedile el reporte del mes",
    texto:
      "Cuánto entró, cuánto salió, qué te queda. Contado en palabras, no sólo en una tabla que después tenés que interpretar.",
  },
  {
    icon: "alert",
    titulo: "Enterate antes de quedarte sin stock",
    texto:
      "El asistente mira tus movimientos y te avisa qué se está por acabar y quién te debe plata, sin que se lo preguntes.",
  },
];

function almacenamiento(bytes: number) {
  if (!Number.isFinite(bytes)) return "Sin límite";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${Math.round(mb / 1024)} GB` : `${Math.round(mb)} MB`;
}

const cantidad = (n: number) => (Number.isFinite(n) ? n.toLocaleString("es-PE") : "Sin límite");

export default function Home() {
  const planes = (Object.keys(PLAN_LIMITS) as Plan[]).map((p) => ({
    plan: p,
    limites: PLAN_LIMITS[p],
  }));

  return (
    <>
      <IconSprite />
      <Ambient />

      <main className="relative z-10 mx-auto w-full max-w-5xl px-5 py-14 md:py-20">
        {/* Portada */}
        <header className="flex flex-col items-center text-center">
          <div className="mark" aria-hidden="true">
            N
          </div>
          <h1 className="stage-title mt-5">EMPRESA AI</h1>
          <p
            className="mt-3 max-w-xl text-lg"
            style={{ color: "var(--ink-2)", textWrap: "balance" }}
          >
            Hablale a tu negocio y respondé con datos, no con intuición.
          </p>
          <p className="mt-3 max-w-lg text-sm" style={{ color: "var(--ink-3)" }}>
            Un asistente que conoce tus ventas, tus gastos y tu inventario — y
            los carga por vos mientras le contás qué pasó.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/auth/signup" className="btn-hud btn-hud-primary no-underline">
              <Icon name="bolt" size={15} />
              Empezar gratis
            </Link>
            <Link href="/auth/login" className="btn-hud no-underline">
              Ya tengo cuenta
            </Link>
          </div>
        </header>

        {/* Qué hace */}
        <section className="mt-16 grid gap-4 md:grid-cols-3" aria-label="Qué hace">
          {CAPACIDADES.map((c) => (
            <div key={c.titulo} className="w">
              <header className="w-head">
                <span className="w-icon">
                  <Icon name={c.icon} size={14} />
                </span>
              </header>
              <h2 className="relative z-10 text-base font-semibold">{c.titulo}</h2>
              <p className="relative z-10 mt-2 text-sm" style={{ color: "var(--ink-2)" }}>
                {c.texto}
              </p>
            </div>
          ))}
        </section>

        {/* Cómo se ve. Cifras de ejemplo, no de un negocio real. */}
        <section className="mt-16" aria-label="Cómo se ve">
          <h2 className="stage-title text-center text-2xl">TU NEGOCIO, EN UN PULSO</h2>
          <p
            className="mx-auto mt-2 max-w-md text-center text-sm"
            style={{ color: "var(--ink-3)" }}
          >
            Widgets que reordenás como quieras. Ejemplo con cifras de muestra.
          </p>

          {/* Pulso a lo ancho, como en el Núcleo real: en un tercio de
              fila los importes completos se parten en dos líneas. */}
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="w md:col-span-2">
              <header className="w-head">
                <span className="w-icon">
                  <Icon name="core" size={14} />
                </span>
                <span className="label flex-1">Pulso del mes</span>
              </header>
              <div className="relative z-10 grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <div className="label">Ingresos</div>
                  <div className="kpi mt-1" style={{ color: "var(--profit)" }}>
                    S/ 8.420,00
                  </div>
                </div>
                <div>
                  <div className="label">Egresos</div>
                  <div className="kpi mt-1" style={{ color: "var(--spark)" }}>
                    S/ 3.180,50
                  </div>
                </div>
              </div>
            </div>

            <div className="w">
              <header className="w-head">
                <span className="w-icon">
                  <Icon name="alert" size={14} />
                </span>
                <span className="label flex-1">Por cobrar</span>
              </header>
              <div className="rows relative z-10">
                <div className="row">
                  <div className="row-main">
                    <div className="row-t">Bodega San Martín</div>
                    <div className="row-s">vence en 3 días</div>
                  </div>
                  <div className="row-v neg">S/ 640,00</div>
                </div>
                <div className="row">
                  <div className="row-main">
                    <div className="row-t">Rosa Quispe</div>
                    <div className="row-s">vence hoy</div>
                  </div>
                  <div className="row-v neg">S/ 215,00</div>
                </div>
              </div>
            </div>

            <div className="w">
              <header className="w-head">
                <span className="w-icon">
                  <Icon name="layers" size={14} />
                </span>
                <span className="label flex-1">Stock más bajo</span>
              </header>
              <div className="rows relative z-10">
                {[
                  ["Perfume ámbar 50ml", 3, 18],
                  ["Frasco vidrio 30ml", 7, 42],
                  ["Etiquetas kraft", 12, 72],
                ].map(([nombre, q, ancho]) => (
                  <div key={nombre as string} className="row">
                    <div className="row-main">
                      <div className="row-t">{nombre}</div>
                      <div className="bar bar-crit">
                        <i style={{ width: `${ancho}%` }} />
                      </div>
                    </div>
                    <div className="row-v neg">{q}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Planes */}
        <section className="mt-16" aria-label="Planes">
          <h2 className="stage-title text-center text-2xl">EMPEZÁ GRATIS</h2>
          <p
            className="mx-auto mt-2 max-w-md text-center text-sm"
            style={{ color: "var(--ink-3)" }}
          >
            El plan Free sirve para llevar un negocio chico de verdad. Se paga
            sólo cuando te queda corto.
          </p>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {planes.map(({ plan, limites }) => (
              <div key={plan} className="w">
                <header className="w-head">
                  <span className="label flex-1">{PLAN_LABELS[plan]}</span>
                  {plan === "free" && (
                    <span className="delta delta-up">Recomendado para empezar</span>
                  )}
                </header>
                <div className="rows relative z-10">
                  <div className="row">
                    <div className="row-main">
                      <div className="row-t">Personas en el equipo</div>
                    </div>
                    <div className="row-v">{cantidad(limites.members)}</div>
                  </div>
                  <div className="row">
                    <div className="row-main">
                      <div className="row-t">Mensajes al asistente</div>
                      <div className="row-s">por mes</div>
                    </div>
                    <div className="row-v">{cantidad(limites.aiMessages)}</div>
                  </div>
                  <div className="row">
                    <div className="row-main">
                      <div className="row-t">Fotos y documentos leídos</div>
                      <div className="row-s">por mes</div>
                    </div>
                    <div className="row-v">{cantidad(limites.ocrCalls)}</div>
                  </div>
                  <div className="row">
                    <div className="row-main">
                      <div className="row-t">Archivos guardados</div>
                    </div>
                    <div className="row-v">{almacenamiento(limites.storageBytes)}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Cierre */}
        <section className="mt-16 flex flex-col items-center text-center">
          <h2 className="stage-title text-2xl">CONTALE QUÉ HACÉS</h2>
          <p className="mt-2 max-w-md text-sm" style={{ color: "var(--ink-2)" }}>
            No hay treinta formularios que llenar. El asistente te hace cuatro
            preguntas y te deja el negocio armado.
          </p>
          <Link
            href="/auth/signup"
            className="btn-hud btn-hud-primary mt-6 no-underline"
          >
            <Icon name="bolt" size={15} />
            Crear mi cuenta
          </Link>
        </section>
      </main>
    </>
  );
}
