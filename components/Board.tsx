"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { Icon, type IconName } from "./Icon";

export type BoardItem = {
  id: string;
  title: string;
  icon: IconName;
  /** Ancho en columnas de 12. Ignorado cuando el tablero es una columna. */
  span?: number;
  /**
   * Sección que abre el encabezado del widget. Sin esto el widget
   * plantea una pregunta ("hay 2 movimientos sin cobrar") y deja al
   * usuario sin forma de ir a resolverla — que era el estado del
   * Núcleo entero: ni un solo enlace saliente en toda la pantalla.
   */
  href?: string;
  node: ReactNode;
};

const SPANS = [4, 6, 8, 12];

function load(key: string, fallback: string[]): string[] {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(raw) && raw.every((k) => typeof k === "string")) return raw;
  } catch {
    /* preferencia corrupta: se ignora y vale el orden por defecto */
  }
  return fallback;
}

/**
 * Tablero de widgets reordenable.
 *
 * El orden y los anchos se guardan en localStorage bajo `storageKey`.
 * Los widgets se renderizan en el servidor y llegan como `node`; acá
 * sólo se los ordena, así que el arrastre no obliga a volver a pedir
 * datos.
 */
export default function Board({
  items,
  storageKey,
  columns = 12,
  arranging: arrangingProp,
}: {
  items: BoardItem[];
  storageKey: string;
  /** 12 = grilla del tablero. 1 = columna lateral de la consola. */
  columns?: 12 | 1;
  /**
   * Modo reorganizar controlado desde afuera. Si se omite, el tablero
   * maneja su propio estado y muestra el botón; si se pasa, no lo
   * muestra — es lo que necesita la consola, donde dos columnas
   * comparten un único interruptor.
   */
  arranging?: boolean;
}) {
  const ids = items.map((i) => i.id);
  const [order, setOrder] = useState<string[]>(ids);
  const [spans, setSpans] = useState<Record<string, number>>({});
  const [ownArranging, setOwnArranging] = useState(false);
  const controlled = arrangingProp !== undefined;
  const arranging = controlled ? arrangingProp : ownArranging;
  const [dragId, setDragId] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const rects = useRef(new Map<string, DOMRect>());
  const drag = useRef<{
    id: string;
    px: number;
    py: number;
    rect: DOMRect;
    moved: boolean;
  } | null>(null);

  // El orden guardado se lee después de montar: leerlo durante el
  // render rompería la hidratación (servidor y cliente diferirían).
  useEffect(() => {
    const saved = load(`${storageKey}.order`, ids);
    // Se descartan ids que ya no existen y se suman los nuevos al final,
    // así una preferencia vieja no esconde un widget recién agregado.
    const merged = [
      ...saved.filter((id) => ids.includes(id)),
      ...ids.filter((id) => !saved.includes(id)),
    ];
    setOrder(merged);
    try {
      setSpans(JSON.parse(localStorage.getItem(`${storageKey}.spans`) || "{}"));
    } catch {
      /* idem */
    }
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, ids.join(",")]);

  const persist = useCallback(
    (nextOrder: string[], nextSpans: Record<string, number>) => {
      try {
        localStorage.setItem(`${storageKey}.order`, JSON.stringify(nextOrder));
        localStorage.setItem(`${storageKey}.spans`, JSON.stringify(nextSpans));
      } catch {
        /* sin almacenamiento (modo privado): el orden vale sólo en esta sesión */
      }
    },
    [storageKey]
  );

  useEffect(() => {
    // Sólo el tablero no controlado toca la clase global: si lo hicieran
    // las dos columnas de la consola, la que se desmonta primero se la
    // sacaría a la otra.
    if (controlled) return;
    document.body.classList.toggle("arranging", arranging);
    return () => document.body.classList.remove("arranging");
  }, [arranging, controlled]);

  // FLIP: tras cada cambio de orden se anima la diferencia de posición.
  // La tarjeta arrastrada no se anima — se re-ancla para seguir pegada
  // al puntero aunque su celda se haya movido debajo.
  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const id of order) {
      const el = cardRefs.current.get(id);
      if (!el) continue;
      const prev = rects.current.get(id);
      const next = el.getBoundingClientRect();
      rects.current.set(id, next);
      if (!prev || reduce || id === dragId) continue;
      const dx = prev.left - next.left;
      const dy = prev.top - next.top;
      if (!dx && !dy) continue;
      el.animate(
        [{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }],
        { duration: 280, easing: "cubic-bezier(.18,1.3,.35,1)" }
      );
    }
  }, [order, spans, dragId]);

  const move = useCallback(
    (from: number, to: number) => {
      setOrder((cur) => {
        if (to < 0 || to >= cur.length || from === to) return cur;
        const next = [...cur];
        const [k] = next.splice(from, 1);
        next.splice(to, 0, k);
        persist(next, spans);
        return next;
      });
    },
    [persist, spans]
  );

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (!arranging) return;
    const target = e.target as HTMLElement;
    // Los botones propios del widget siguen funcionando; sólo el mango
    // (o el cuerpo de la tarjeta) inicia el arrastre.
    if (!target.closest("[data-grip]") && target.closest("button")) return;
    const el = cardRefs.current.get(id);
    if (!el) return;
    e.preventDefault();
    drag.current = {
      id,
      px: e.clientX,
      py: e.clientY,
      rect: el.getBoundingClientRect(),
      moved: false,
    };
    el.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.px;
    const dy = e.clientY - d.py;
    // Umbral: evita que un click se convierta en arrastre accidental.
    if (!d.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      d.moved = true;
      setDragId(d.id);
    }
    const el = cardRefs.current.get(d.id);
    if (!el) return;

    // La celda de origen se mueve al reordenar: se compensa con la
    // diferencia entre el rect inicial y el actual, así la tarjeta
    // queda pegada al puntero sin saltos.
    const now = rects.current.get(d.id);
    const ox = now ? d.rect.left - now.left : 0;
    const oy = now ? d.rect.top - now.top : 0;
    el.style.transform = `translate(${dx + ox}px,${dy + oy}px) scale(1.03) rotate(1deg)`;

    const overId = order.find((id) => {
      if (id === d.id) return false;
      const r = cardRefs.current.get(id)?.getBoundingClientRect();
      return (
        r &&
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom
      );
    });
    if (overId) move(order.indexOf(d.id), order.indexOf(overId));
  };

  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const el = cardRefs.current.get(d.id);
    if (el) {
      el.style.transform = "";
      if (d.moved && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        el.animate(
          [{ transform: "scale(1.04)" }, { transform: "scale(.99)" }, { transform: "none" }],
          { duration: 240, easing: "cubic-bezier(.18,1.3,.35,1)" }
        );
      }
    }
    setDragId(null);
  };

  const onKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (!(e.target as HTMLElement).closest("[data-grip]")) return;
    const i = order.indexOf(id);
    let to: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = i + 1;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = i - 1;
    if (to === null) return;
    e.preventDefault();
    move(i, to);
  };

  const cycleSpan = (id: string, base: number) => {
    setSpans((cur) => {
      const now = cur[id] ?? base;
      const next = { ...cur, [id]: SPANS[(SPANS.indexOf(now) + 1) % SPANS.length] };
      persist(order, next);
      return next;
    });
  };

  const byId = new Map(items.map((i) => [i.id, i]));

  return (
    <div>
      {!controlled && (
        <div className="mb-4 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOwnArranging((v) => !v)}
            className={`btn-hud ${arranging ? "btn-hud-on" : ""}`}
            aria-pressed={arranging}
          >
            <Icon name="layout" size={15} />
            {arranging ? "Listo" : "Reorganizar"}
          </button>
          {arranging && (
            <p className="label" role="status">
              Arrastrá las tarjetas o usá ← → sobre el mango
            </p>
          )}
        </div>
      )}

      <div
        ref={containerRef}
        className={
          columns === 12
            ? "grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-12"
            : "flex flex-col gap-3"
        }
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {order.map((id, i) => {
          const item = byId.get(id);
          if (!item) return null;
          const span = spans[id] ?? item.span ?? 4;
          return (
            <section
              key={id}
              ref={(el) => {
                if (el) cardRefs.current.set(id, el);
                else cardRefs.current.delete(id);
              }}
              className={`w ${hydrated ? "" : "w-boot"} ${dragId === id ? "dragging" : ""}`}
              style={
                {
                  "--d": `${i * 22}ms`,
                  ...(columns === 12
                    ? { gridColumn: `span ${span} / span ${span}` }
                    : null),
                } as React.CSSProperties
              }
              onPointerDown={(e) => onPointerDown(e, id)}
              onKeyDown={(e) => onKeyDown(e, id)}
              onPointerMoveCapture={(e) => {
                // Halo magnético: el gradiente sigue al puntero.
                const el = e.currentTarget;
                const r = el.getBoundingClientRect();
                el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
                el.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
              }}
            >
              <header className="w-head">
                {item.href && !arranging ? (
                  // Mientras se reordena el tablero el encabezado deja
                  // de ser un enlace: ahí el gesto esperado es arrastrar,
                  // no navegar (y onPointerDown sólo arrastra cuando
                  // `arranging` está activo, así que fuera de ese modo
                  // no compiten entre sí).
                  <Link href={item.href} className="w-open no-underline">
                    <span className="w-icon">
                      <Icon name={item.icon} size={14} />
                    </span>
                    <span className="label truncate">{item.title}</span>
                    <Icon name="back" size={12} />
                  </Link>
                ) : (
                  <>
                    <span className="w-icon">
                      <Icon name={item.icon} size={14} />
                    </span>
                    <span className="label flex-1 truncate">{item.title}</span>
                  </>
                )}
                {arranging && columns === 12 && (
                  <button
                    type="button"
                    className="grip"
                    onClick={() => cycleSpan(id, item.span ?? 4)}
                    aria-label={`Cambiar el ancho de ${item.title}`}
                  >
                    <Icon name="layout" size={14} />
                  </button>
                )}
                <button
                  type="button"
                  className="grip"
                  data-grip
                  aria-label={`Mover ${item.title}. Usá las flechas para reordenar.`}
                >
                  <Icon name="grip" size={14} />
                </button>
              </header>
              {item.node}
            </section>
          );
        })}
      </div>
    </div>
  );
}
