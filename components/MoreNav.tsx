"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon, type IconName } from "./Icon";

export type MoreNavItem = {
  href: string;
  icon: IconName;
  label: string;
  /** La sección que se está viendo — se marca aunque no esté en la barra. */
  current?: boolean;
};
export type MoreNavGroup = { label: string; items: MoreNavItem[] };

/**
 * Quinto lugar de la barra inferior en móvil: abre una hoja con todas
 * las secciones que no entran en la barra, agrupadas igual que el riel
 * de escritorio.
 *
 * Antes la barra mostraba los primeros cinco destinos del riel y los
 * once restantes no tenían NINGUNA otra entrada — ni desde el Núcleo
 * (que no enlazaba a nada) ni por los globos de ayuda del riel, que no
 * existen sin mouse. Sólo se llegaba escribiendo la URL a mano.
 */
export default function MoreNav({ groups }: { groups: MoreNavGroup[] }) {
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Escape cierra, y el foco vuelve al botón que abrió — sin esto,
  // quien navega con teclado queda sin punto de referencia al cerrar.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    if (open) sheetRef.current?.focus();
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="nav-btn nav-btn-labeled"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="layout" />
        <span>Más</span>
      </button>

      {open && (
        <>
          <div className="sheet-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="Todas las secciones"
            tabIndex={-1}
            className="sheet"
          >
            <div className="sheet-grab" aria-hidden="true" />
            {groups.map((g) => (
              <section key={g.label}>
                <p className="sheet-group">{g.label}</p>
                <div className="sheet-items">
                  {g.items.map((it) => (
                    <Link
                      key={it.href}
                      href={it.href}
                      className="sheet-item no-underline"
                      aria-current={it.current ? "page" : undefined}
                      onClick={() => setOpen(false)}
                    >
                      <span className="w-icon">
                        <Icon name={it.icon} size={14} />
                      </span>
                      {it.label}
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
