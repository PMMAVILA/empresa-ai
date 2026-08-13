# Empresa AI — Plataforma empresarial AI-native

Construido a partir de `especificacion_plataforma_empresarial_ai.md`.
El documento exige trabajar por fases (sección 50) — este repo avanza
paso a paso siguiendo el "Orden de implementación recomendado" (sección 49).

## Estado actual: Paso 10 completo (API interna de herramientas del agente)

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

- [x] Patrón reusable de aislamiento multi-tenant (Paso 5): triggers
      genéricos `private.handle_business_insert`/`handle_business_update`
      (autocompletan `created_by`/`updated_by`/`created_at`/`updated_at`,
      y bloquean cambiar `organization_id`/`created_by`/`created_at`
      después de creada la fila) + las 4 policies RLS estándar — ver
      "Patrón de tablas de negocio" más abajo. Verificado con una tabla
      temporal (creada y borrada en la misma verificación).

- [x] Esquema de negocio (Paso 6): 10 tablas (`units`, `categories`,
      `products`, `customers`, `suppliers`, `transactions`,
      `transaction_items`, `payments`, `inventory`,
      `inventory_movements`), todas con el patrón del Paso 5 aplicado
      mecánicamente (triggers + 4 policies cada una — 40 policies en
      total, verificadas).
- [x] UI de datos maestros (Paso 7a): lista + alta de clientes,
      proveedores y productos en `/dashboard/org/[id]/{customers,
      suppliers,products}` — probado en el navegador con datos reales,
      `created_by`/`organization_id` confirmados correctos en la base.
      Sin edición/borrado todavía (mismo criterio que el Paso 4).
- [x] Transacciones, pagos e inventario (Paso 7b): ingresos/egresos con
      líneas de detalle dinámicas (`NewTransactionForm.tsx` — primer
      componente cliente con estado del proyecto), total calculado
      server-side vía RPC `create_transaction` (atómica, sin
      SECURITY DEFINER — respeta la RLS del usuario que llama).
      Detalle de transacción con registro de pagos. Inventario con
      registro de movimientos (entrada/salida/ajuste) que actualiza el
      stock automáticamente vía trigger. Todo probado en el navegador
      con datos reales (2 líneas en una misma transacción confirmadas
      en la base, secuencia in/out/adjustment de stock verificada
      paso a paso).

- [x] Storage de documentos y fotos (Paso 8): buckets privados
      `documents`/`photos` en Supabase Storage (acceso vía signed URLs
      de 5 min, no URLs públicas), con policies de `storage.objects`
      basadas en `storage.foldername(name)` — mismo carpeteo por
      `organization_id` que el resto del proyecto. Tablas `documents`/
      `photos` con el patrón estándar del Paso 5. Subida general en
      `/documents` y `/photos`, y subida vinculada directamente desde
      el detalle de una transacción (`linked_entity_type`/`_id`).
      Probado en el navegador: documento suelto, foto, y documento
      vinculado a una transacción (aparece en ambos lados) — todo
      confirmado en la base con hash SHA-256 y ruta de storage
      correctos.

- [x] Auditoría (Paso 9): tabla `audit_logs` de solo lectura para el
      cliente (nada de INSERT/UPDATE/DELETE directo — solo escribe el
      trigger `private.log_audit()`, `security definer`). Aplicado
      automáticamente a las 14 tablas relevantes (organizaciones,
      membresías, y las 12 tablas de negocio/archivos) vía trigger
      genérico — ninguna server action tiene que loguear a mano.
      `organizations` es caso especial (usa su propio `id` como
      alcance, no tiene columna `organization_id`). UI en
      `/dashboard/org/[id]/audit`. Bug real encontrado y corregido en
      el camino: faltaba la FK `audit_logs.user_id → profiles.id`
      (mismo patrón de bug que ya había aparecido en el Paso 4), sin
      la cual la página quedaba vacía en silencio.

- [x] API interna de herramientas del agente (Paso 10): catálogo de 10
      herramientas tipadas (`lib/ai/tools/`) siguiendo la interfaz
      `AgentTool` de la sección 37 — `create_customer`,
      `find_customers`, `create_supplier`, `find_suppliers`,
      `create_product`, `find_products`, `create_transaction`,
      `find_transactions`, `record_inventory_movement`,
      `get_inventory_status`. Cada una valida su input con `zod`,
      chequea el rol del usuario (`assertRole`, defensa extra sobre la
      RLS) y ejecuta contra `context.organizationId` — nunca un
      `organization_id` que venga del input. `create_transaction`
      reutiliza el RPC del Paso 7b, no duplica lógica. La auditoría
      del Paso 9 cubrió este camino nuevo automáticamente, sin código
      adicional (confirmado en la base). Verificado con una página de
      debug temporal (creada, probada y borrada — el catálogo de
      herramientas queda, listo para Paso 11-12). Todavía no hay
      agente que las invoque desde una conversación real.

Con esto, las primeras 10 casillas del MVP (sección 41) están
funcionales de punta a punta: auth, organizaciones, clientes,
proveedores, productos, ingresos, egresos, inventario básico,
documentos/fotos (sin OCR todavía), y auditoría completa de todos los
cambios — y ahora además existe el catálogo de herramientas listo
para conectar el agente real.

Explícitamente fuera de esta fase (vienen después, cada una con su
propio plan aprobado):

- Edición/borrado de clientes, proveedores, productos, transacciones,
  documentos, fotos (refinamiento)
- Categorías/unidades (sin UI todavía — por eso esos selectores no
  aparecen en los formularios de producto/transacción)
- Vincular automáticamente egresos con movimientos de inventario
  (decisión de lógica de negocio pendiente)
- Edición de rol / expulsión de miembros / invitación a no-registrados
  / reseteo de contraseña / OAuth social (refinamientos posteriores)
- OCR/extracción de datos de documentos (Paso 14) — campos como
  `provider`/`document_number`/`total`/`extracted_data` se agregan a
  `documents` recién ahí
- Agente IA real conectado a los proveedores, invocando estas
  herramientas desde una conversación (Paso 11-13)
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

## Patrón de tablas de negocio

Toda tabla de negocio nueva (Paso 6 en adelante: `customers`,
`transactions`, `products`, etc.) debe seguir esta receta para heredar
el aislamiento multi-tenant automáticamente:

```sql
create table public.<tabla> (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  -- columnas propias de la tabla acá --
  created_at timestamptz,
  updated_at timestamptz,
  created_by uuid,
  updated_by uuid
  -- agregar deleted_at/version/status cuando corresponda --
);

create trigger set_business_insert before insert on public.<tabla>
  for each row execute function private.handle_business_insert();
create trigger set_business_update before update on public.<tabla>
  for each row execute function private.handle_business_update();

alter table public.<tabla> enable row level security;

create policy "org members can read" on public.<tabla>
  for select using (private.is_org_member(organization_id));
create policy "org members can insert" on public.<tabla>
  for insert with check (private.is_org_member(organization_id));
create policy "org members can update" on public.<tabla>
  for update using (private.is_org_member(organization_id))
  with check (private.is_org_member(organization_id));
create policy "org admins can delete" on public.<tabla>
  for delete using (private.is_org_admin(organization_id));
```

Los triggers (`private.handle_business_insert`/`handle_business_update`)
autocompletan las columnas de auditoría y bloquean que un `UPDATE`
cambie `organization_id`, `created_by` o `created_at` — así ningún
registro puede "moverse" a otra organización. Borrado restringido a
owner/admin; lectura/creación/edición para cualquier miembro (sin
permisos granulares por módulo todavía — eso es una tabla
`permissions`/`role_permissions` que se agrega recién cuando haga
falta, no antes).
