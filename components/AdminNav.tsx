import Link from "next/link";

const LINKS = [
  { href: "/admin", label: "Organizaciones" },
  { href: "/admin/users", label: "Usuarios" },
  { href: "/admin/tasks", label: "Tareas" },
] as const;

/** Nav simple del panel de control maestro — no usa OrgShell a
 *  propósito (esto es de plataforma, no de una organización). */
export default function AdminNav({ active }: { active: "orgs" | "users" | "tasks" }) {
  const activeHref =
    active === "orgs" ? "/admin" : active === "users" ? "/admin/users" : "/admin/tasks";
  return (
    <nav className="flex w-full max-w-3xl gap-2 text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={`rounded px-3 py-1.5 no-underline ${
            l.href === activeHref ? "bg-black text-white" : "border text-gray-600"
          }`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
