"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./Icon";

export type OrgBreve = { id: string; name: string };

/**
 * La píldora con el nombre del negocio pasa a ser un selector.
 *
 * Antes cambiar de negocio (o crear uno) obligaba a volver a
 * /dashboard, que para quien tiene uno solo es un menú de un ítem que
 * hay que atravesar. Es el patrón de siempre en herramientas
 * multi-espacio: el nombre del lugar donde estás también es la puerta
 * a los demás.
 */
export default function OrgSwitcher({
  orgId,
  orgName,
  orgs,
}: {
  orgId: string;
  orgName: string;
  orgs: OrgBreve[];
}) {
  const [open, setOpen] = useState(false);
  const cajaRef = useRef<HTMLDivElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        botonRef.current?.focus();
      }
    };
    const alClickear = (e: MouseEvent) => {
      if (!cajaRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", alTeclear);
    document.addEventListener("mousedown", alClickear);
    return () => {
      document.removeEventListener("keydown", alTeclear);
      document.removeEventListener("mousedown", alClickear);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={cajaRef}>
      <button
        ref={botonRef}
        type="button"
        className="pill"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="org-dot" />
        <span className="truncate font-semibold">{orgName}</span>
        {/* `down` es la flecha diagonal de tendencia; el chevron sale
            de rotar `back` (ver .pill svg:last-child en globals.css). */}
        <Icon name="back" size={11} />
      </button>

      {open && (
        <div className="menu" role="menu">
          {orgs.length > 1 && <p className="menu-label">Tus negocios</p>}
          {orgs.map((o) => (
            <Link
              key={o.id}
              href={`/dashboard/org/${o.id}`}
              className="menu-item no-underline"
              role="menuitem"
              aria-current={o.id === orgId ? "true" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className="org-dot" />
              <span className="truncate">{o.name}</span>
            </Link>
          ))}
          <div className="menu-sep" />
          <Link
            href="/dashboard/onboarding"
            className="menu-item no-underline"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="bolt" size={14} />
            Crear un negocio
          </Link>
          <Link
            href="/dashboard"
            className="menu-item no-underline"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="layout" size={14} />
            Ver todos
          </Link>
        </div>
      )}
    </div>
  );
}
