# Empresa AI — Plataforma empresarial AI-native

Construido a partir de `especificacion_plataforma_empresarial_ai.md`.
El documento exige trabajar por fases (sección 50) — este repo avanza
paso a paso siguiendo el "Orden de implementación recomendado" (sección 49).

## Estado actual: Paso 4 completo (Organizaciones y miembros)

Completado:

- [x] Scaffold Next.js 14 (App Router) + TypeScript + Tailwind.
- [x] Arquitectura de carpetas modular (`app/`, `lib/ai/`, `lib/supabase/`,
      `supabase/migrations/`).
- [x] Interfaz abstracta `AIProvider` (`lib/ai/provider.ts`) — sin
      implementación real todavía.
- [x] Proyecto Supabase creado (`sa-east-1`, organización PMAVILA Org),
      extensión `pgvector` habilitada (movida al schema `extensions`).
- [x] Cliente de Supabase (`lib/supabase/client.ts`) y variables de
      entorno conectadas.
- [x] Autenticación con email + contraseña (`@supabase/ssr`): signup,
      confirmación por email, login, logout.
- [x] `middleware.ts` refresca la sesión y protege `/dashboard`.
- [x] Tabla `public.profiles` poblada automáticamente vía trigger, con
      RLS (cada usuario ve su propio perfil y el de compañeros de
      organización compartida).
- [x] `organizations` + `organization_members` con roles fijos (owner,
      admin, manager, accountant, employee, viewer). Creación de
      organización y alta de miembros solo vía funciones `SECURITY
      DEFINER` controladas (`create_organization`,
      `add_organization_member`) — sin INSERT/UPDATE directo para el
      cliente. Helpers de RLS (`is_org_member`, `is_org_admin`) viven
      en un schema `private` no expuesto por la API.
- [x] `get_advisors` (security) limpio — solo warnings esperados
      (las dos funciones RPC intencionalmente invocables por usuarios
      autenticados, y el toggle general de "Leaked Password
      Protection" pendiente de activar manualmente en el dashboard).

Explícitamente fuera de esta fase (vienen después, cada una con su
propio plan aprobado):

- RLS multi-tenant genérico por `organization_id` para tablas de
  negocio (Paso 5)
- Edición de rol / expulsión de miembros / invitación a no-registrados
  / reseteo de contraseña / OAuth social (refinamientos posteriores)
- Esquema de base de datos de negocio (Paso 6)
- Ingresos/egresos/clientes/proveedores/inventario (Paso 7)
- Storage de documentos y fotos (Paso 8)
- Auditoría (Paso 9)
- API interna de herramientas del agente (Paso 10)
- Agente IA real conectado a los proveedores (Paso 11-12)
- Todo lo demás: OCR, deduplicación, búsqueda semántica, dashboard,
  widgets, reportes, alertas, tareas, memoria, Freemium, comunidad,
  WhatsApp.

## Instalar y correr

```bash
npm install
cp .env.local.example .env.local   # ya viene con las credenciales de Supabase cargadas
npm run dev
```

Abre `http://localhost:3000` (si el puerto está ocupado por otro
proyecto, correlo en otro con `npm run dev -- -p <puerto>` — pero en
ese caso hay que actualizar `NEXT_PUBLIC_SITE_URL` en `.env.local` y el
Site URL/Redirect URLs en el dashboard de Supabase para que coincidan).

## Variables de entorno

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` —
  ya cargadas en `.env.local` (proyecto Supabase `empresa-ai`, región
  `sa-east-1`).
- `NEXT_PUBLIC_SITE_URL` — usado en el link de confirmación de email;
  debe coincidir con el puerto real y estar en la lista de Redirect
  URLs del dashboard de Supabase (Authentication → URL Configuration).
- Claves de proveedores de IA (`OPENROUTER_API_KEY`, `GROQ_API_KEY`,
  `NVIDIA_API_KEY`, `GEMINI_API_KEY`, etc.) — vacías por ahora, se
  completan cuando se implemente el agente (Paso 11-12).

`.env.local` está en `.gitignore`, nunca se sube al repositorio.
