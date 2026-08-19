"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "./Icon";
import { signOut } from "@/app/dashboard/actions";

/**
 * El avatar de la barra superior pasa a ser el menú de cuenta.
 *
 * Antes era un <div> decorativo con las iniciales que no hacía nada —
 * justo el lugar donde todo el mundo busca lo de su cuenta. Acá va lo
 * que es global (no depende del negocio en el que estés): las cuentas
 * conectadas de Google, la comunidad, el control maestro y salir.
 */
export default function AccountMenu({
  email,
  esControlMaestro,
}: {
  email?: string;
  esControlMaestro?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cajaRef = useRef<HTMLDivElement>(null);
  const botonRef = useRef<HTMLButtonElement>(null);
  const iniciales = (email ?? "?").slice(0, 2).toUpperCase();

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
        className="avatar-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Tu cuenta"
        title={email}
        onClick={() => setOpen((v) => !v)}
      >
        {iniciales}
      </button>

      {open && (
        <div className="menu menu-derecha" role="menu">
          {email && <p className="menu-label truncate">{email}</p>}
          <Link
            href="/dashboard/integrations"
            className="menu-item no-underline"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="bolt" size={14} />
            Cuentas conectadas
          </Link>
          <Link
            href="/dashboard/community"
            className="menu-item no-underline"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <Icon name="users" size={14} />
            Comunidad
          </Link>
          {esControlMaestro && (
            <Link
              href="/admin"
              className="menu-item no-underline"
              role="menuitem"
              style={{ color: "var(--amber)" }}
              onClick={() => setOpen(false)}
            >
              <Icon name="shield" size={14} />
              Control maestro
            </Link>
          )}
          <div className="menu-sep" />
          <form action={signOut}>
            <button type="submit" className="menu-item w-full" role="menuitem">
              <Icon name="back" size={14} />
              Cerrar sesión
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
