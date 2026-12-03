<p align="center"><img src="docs/readme/banner.svg" alt="Empresa AI" width="100%"></p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-000000?logo=nextdotjs&logoColor=white" alt="Next.js 14">
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <img src="https://img.shields.io/badge/Supabase-Postgres%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/pgvector-b%C3%BAsqueda%20sem%C3%A1ntica-336791?logo=postgresql&logoColor=white" alt="pgvector">
  <img src="https://img.shields.io/badge/Telegram-Bot%20API-26A5E4?logo=telegram&logoColor=white" alt="Telegram">
  <img src="https://img.shields.io/badge/avance-29%20de%2040%20puntos-F59E0B" alt="Avance 29 de 40">
</p>

# Empresa AI — Plataforma empresarial AI-native

Construido a partir de `especificacion_plataforma_empresarial_ai.md`.
El documento exige trabajar por fases (sección 50) — este repo avanza
paso a paso siguiendo el "Orden de implementación recomendado" (sección 49).

## ✨ Bondades

- **Gestionar el negocio conversando**: por texto o voz, el agente registra ventas, gastos, pagos e inventario usando 13 herramientas reales, y pide confirmación antes de ejecutar.
- **Lee tus comprobantes**: OCR/visión con failover entre 3 proveedores, RUC incluido, y detección de duplicados por proveedor, monto, fecha y hash.
- **Encuentra por significado**: búsqueda semántica en documentos con embeddings y `pgvector`.
- **Multi-empresa segura**: organizaciones, roles (owner, admin, manager, accountant, employee, viewer) y RLS en cada tabla; documentos con signed URLs de 5 minutos.
- **Todo queda auditado**: registro de cambios y patrón reusable de tablas de negocio.
- **Ve cómo va**: dashboard con KPIs y tendencias, reportes con narrativa y alertas financieras priorizadas.
- **Donde estés**: canal de Telegram con el mismo agente, Gmail y Google Calendar por usuario.
- **Panel de control maestro** para el super-admin: aprobación de owners, vistas por rol y excepciones por usuario.

## 📸 Capturas

> El resto de pantallas necesita la base de Supabase del proyecto; esta captura se tomó sin conectarla.

<p align="center"><img src="docs/readme/login.png" alt="Pantalla de acceso con el tema visual Núcleo" width="100%"></p>

## 🧭 Cómo funciona

<p align="center"><img src="docs/readme/arquitectura.svg" alt="Cómo funciona Empresa AI" width="100%"></p>

> Avance detallado en el [Checklist consolidado](#checklist-consolidado) · Para correrlo: [Instalar y correr](#instalar-y-correr).

---

## Estado actual: Control maestro de plataforma (super-admin)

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

- [x] Conexión de Google por usuario + herramientas de email/calendario
      (Sub-pasada 1, ampliando el bloque de IA original): cada usuario
      conecta su propia cuenta de Gmail/Calendar con un clic desde
      `/dashboard/integrations` (tabla `user_integrations`, RLS
      estricta — cada quien ve/toca solo su propia fila, sin
      `organization_id` porque la conexión es de la persona, no de una
      organización puntual). Reutiliza la misma credencial OAuth de
      Google Cloud que Crysis (Client ID/Secret), con un Redirect URI
      propio. Herramientas nuevas: `send_email`, `create_calendar_event`
      (equivalentes a las de Crysis, pero con el OAuth del usuario en
      vez de uno fijo) y `list_recent_emails` (nueva, solo lectura).
      Probadas en el navegador contra una cuenta de Google real: correo
      enviado de verdad, evento creado de verdad (con link real a
      Calendar), y lista de correos recientes — bug real encontrado y
      corregido en el camino (`max_results` llegaba como string desde
      un form HTML, el schema de zod esperaba `number`; se corrigió
      con `z.coerce.number()`).

- [x] Rediseño visual unificado (Sub-pasada 2): paleta ámbar/naranja de
      Crysis (`core.bg/panel/nucleus/amber/orange/spark/ghost` en
      `tailwind.config.ts`) aplicada a **todo** el proyecto sin editar
      ninguna de las ~16 páginas existentes — se logró remapeando los
      tokens de Tailwind que el código ya usaba (`gray-500`,
      `red-600`, `bg-black`+`text-white`, `border` sin color) más 3
      reglas de `@layer base` en `globals.css` (fondo/texto del
      `body`, color de los links, y fondo oscuro para
      `input`/`select`/`textarea`, que si no quedaban blancos por
      defecto del navegador). Tipografía de título (`Space Grotesk`,
      la misma que Crysis) vía una regla `h1` en base, también sin
      tocar páginas. Confirmado visualmente en el navegador.

- [x] Voz — infraestructura (Sub-pasada 3): `app/api/speak/route.ts`
      (TTS server-side, originalmente vía ElevenLabs, copia exacta del
      de Crysis — reemplazado en Sub-pasada 7, ver más abajo) y
      `lib/useVoice.ts` (STT nativo del navegador,
      `es-419`, push-to-talk). Simplificado respecto a Crysis: sin
      `micLevel`/`audioLevel` ni máquina de estados, porque acá
      todavía no hay Núcleo que animar (eso es Paso 17-18). Probado
      en Chrome real (Edge/Opera fallan el STT, lección ya aprendida
      en Crysis). Sin UI de conversación todavía donde usarlo — se
      conecta en la última sub-pasada (agente orquestador).

- [x] Agente orquestador real + pantalla de chat con voz (Sub-pasada 4,
      cierre del bloque de IA): `/dashboard/org/[id]/chat` conecta el
      catálogo completo de 13 herramientas (10 de negocio + 3 de
      Google) con voz (Sub-pasada 3) en una conversación real.
      Encontrado y corregido en vivo, con datos reales (no en el
      código, en uso real) — cada uno un bug de **confianza**, no solo
      técnico:
      - El orquestador original (OpenRouter, modelo gratis) confirmaba
        acciones sin ejecutarlas y se quedó sin cupo (50 pedidos/día).
        Reemplazado por una cadena de failover con 4 proveedores
        propios e independientes (Groq, NVIDIA/Nemotron, Gemini,
        Mistral, cada uno con su propia cuota — probados empíricamente
        con el catálogo real de herramientas: `tool_choice` forzado
        real, sin corromper acentos en español; orden ajustado en
        Sub-pasada 5, ver más abajo). Cerebras y SambaNova quedaron
        afuera: pese a anunciarse "gratis sin tarjeta", ambos
        terminaron pidiendo método de pago.
      - `safeReply()`: filtro aplicado a toda respuesta antes de
        mostrarla — nunca se le muestra al usuario JSON crudo ni texto
        con forma de tool-call (el modelo a veces lo devuelve como
        texto plano en vez de estructurado).
      - Nunca se confirma una acción sin haberla ejecutado de verdad:
        si `tool.execute()` falla, la respuesta sale de código
        (`result.success === false`), nunca de una "confirmación" del
        LLM sobre un resultado que no ocurrió.
      - Encadenado de pasos con datos reales (`lib/ai/providers.ts` +
        loop en la ruta del chat, máximo 4 pasos): un pedido como
        "buscá a Piero y mandale un correo" requiere dos herramientas
        — buscar primero, actuar después. El modelo no puede inventar
        un dato (email, teléfono) que no salió de una herramienta
        real. Una vez que una acción con efecto real (`WRITE_ROLES`,
        ej. `send_email`) tiene éxito, el turno se cierra ahí —
        nunca se le da la chance de repetirla (se detectó en vivo:
        mandó el mismo correo 3 veces seguidas antes del fix).
      - `create_customer`/`create_supplier`/`create_product` ahora
        verifican duplicados por nombre antes de insertar — el modelo
        confundía "buscar" con "crear" y terminó duplicando un cliente
        real en la base.
      - Si una búsqueda (`find_*`) devuelve más de un resultado, el
        agente pregunta cuál en vez de elegir uno solo.
      - MIME del `Subject` de `send_email` codificado en RFC 2047
        (`encoded-word`) — sin eso, los acentos llegaban corruptos
        ("cotizaciÃ³n").
      Todo verificado con acciones reales: cliente encontrado en la
      base, correo real recibido con el asunto/acentos correctos,
      evento de calendario real, y los tres casos de fallo (Google
      desconectado, nombre ambiguo, proveedor caído) mostrando un
      mensaje honesto en vez de una confirmación falsa.

- [x] Flujo guiado de correo + firma con formato enriquecido
      (Sub-pasada 5): pedido explícito del usuario — que `send_email`
      nunca se ejecute sin antes buscar al destinatario, pedir lo que
      falte, mostrar una vista previa y esperar confirmación real; más
      una firma personal con negrita/color/fuente/imágenes, no solo
      texto plano. También acá aparecieron bugs de confianza nuevos en
      pruebas en vivo, cada uno con su guarda de código (nunca solo de
      prompt):
      - `preview_email` (solo lectura) arma la vista previa sin
        enviar nada; `send_email` sigue siendo la única que ejecuta.
      - **Guarda de destinatario verificado**: `send_email`/
        `preview_email` rechazan cualquier `to` que no haya salido de
        un `find_customers`/`find_suppliers` real en el pedido, ni lo
        haya escrito el usuario — se vio en vivo al modelo saltarse la
        búsqueda e inventar `piero@example.com`.
      - **Guarda de repetición**: si el modelo repite exactamente la
        misma llamada (mismo tool + mismos argumentos) dentro de un
        mismo pedido, se corta y se le pide que responda con lo que ya
        sabe — se vio en vivo `find_customers` repetido 4 veces
        seguidas sin nunca contestar.
      - **Vista previa obligatoria y de un solo uso**: tabla
        `pending_email_previews` (RLS: cada usuario solo ve/edita la
        suya). `preview_email` graba ahí destinatario/asunto/cuerpo;
        `send_email` solo se ejecuta si existe una fila que coincide
        exactamente (y no muy vieja) — y la borra al mandar el correo,
        así no se puede reenviar dos veces confirmando otra vez. Hacía
        falta esto porque la vista previa y el "sí, enviá" del usuario
        caen en pedidos HTTP distintos — un modelo, en una prueba real,
        saltó directo a `send_email` sin mostrar nunca la vista previa.
      - **`ask_user`**: herramienta liviana, sin ningún efecto real,
        para cuando al modelo le falta un dato (ej. el cuerpo del
        correo) — sin esto, `tool_choice: "required"` lo dejaba sin
        salida para simplemente preguntar, y se quedaba trabado.
      - `safeReply()` ganó un patrón más (`<function(...)=...>` con
        formato de código/snake_case) — se vio un formato de fuga
        nuevo, distinto a los anteriores (JSON crudo, `<TOOLCALL>`).
      - Los `fetch()` a los 4 proveedores no tenían timeout — si uno
        se quedaba sin responder (no un error, silencio), toda la
        cadena se congelaba esperándolo para siempre. Ahora cada
        intento corta a los 20s (`AbortSignal.timeout`) y sigue al
        siguiente proveedor.
      - Orden de la cadena reajustado con evidencia real del día: Groq
        casi sin cupo diario (falla rápido, no molesta) y Nemotron
        tardando el timeout completo en cada intento — se lo movió al
        final para no pagar ese costo en cada pedido.
      Firma enriquecida: editor visual (TipTap) en
      `/dashboard/integrations` — negrita, itálica, color, fuente,
      tamaño, insertar imagen, e importar un `.html` ya armado
      (soporta imágenes incrustadas en base64, típicas de firmas
      exportadas de Outlook/Gmail). Sanitizada con DOMPurify al
      guardar (`profiles.email_signature`) — nunca se confía en que el
      editor, o un `.html` externo, no traiga algo raro, porque esa
      firma se reinyecta en cada correo real. Imágenes subidas a un
      bucket de Storage **público** (`signature-images`) — excepción
      deliberada al patrón privado de `documents`/`photos` (Paso 8):
      una imagen de firma tiene que quedar accesible por URL para
      siempre, sin sesión, porque la abre el cliente de correo de
      cualquier destinatario. El correo completo (cuerpo + firma) pasa
      de `text/plain` a `text/html` para poder mostrar el formato.
      Verificado en el navegador con una firma real (imagen + negrita
      + color) y un envío real recibido con todo renderizado bien.

- [x] Tablas reales en el chat (Sub-pasada 6): el chat solo podía
      mostrar texto plano — ante pedidos como "dame el detalle en un
      cuadro" el asistente respondía vago, porque no tenía dónde poner
      datos estructurados. La respuesta del endpoint
      (`app/api/org/[id]/chat/route.ts`) ahora puede incluir un campo
      `table` opcional (`{columns, rows}`) armado directamente del
      resultado CRUDO de la última herramienta de lectura ejecutada
      (`find_*`, `get_inventory_status`, etc.) — nunca reconstruido
      por el LLM, mismo criterio que el resto del proyecto de no
      confiarle al modelo datos que tienen que ser exactos. El chat
      (`app/dashboard/org/[id]/chat/page.tsx`) la renderiza como una
      tabla HTML real debajo de la respuesta hablada. Bug real
      encontrado y corregido en el camino: el campo `table` se
      guardaba en el historial del lado del cliente para poder
      mostrarlo, pero ese mismo historial se reenvía tal cual en cada
      pedido nuevo a los proveedores de IA — Groq y Mistral rechazaban
      el pedido entero por un campo que no reconocían en su esquema de
      mensajes. Se corrigió mandándoles solo `role`/`content`, tanto
      del lado del cliente como, por las dudas, también del servidor.
      Verificado en el navegador con datos reales de un cliente.

- [x] Voz gratis — Edge TTS (Sub-pasada 7): ElevenLabs se quedó sin
      créditos en uso real. Reemplazado en `app/api/speak/route.ts`
      por `node-edge-tts` — usa el mismo servicio de voz online que
      usa Microsoft Edge para "leer en voz alta", gratis, sin API key
      ni tarjeta (no es una API oficial soportada por Microsoft; es
      ingeniería inversa de ese servicio, ampliamente usada, pero
      podría dejar de andar si Microsoft lo bloquea — riesgo asumido a
      cambio de no depender de créditos). El paquete solo puede
      escribir a un archivo, no devolver bytes directo, así que se
      escribe a un directorio temporal y se lee el buffer desde ahí.
      Bug real encontrado y corregido en el camino: Next.js rompía el
      binding nativo opcional de `ws` (WebSocket, usado por el
      paquete) al intentar empaquetarlo (`bufferUtil.mask is not a
      function`) — se resolvió marcando `node-edge-tts`/`ws` como
      paquetes externos del servidor en `next.config.js`
      (`experimental.serverComponentsExternalPackages`). Voz
      `es-US-PalomaNeural`. Verificado con audio real generado y
      reproducido en el navegador.

- [x] Edición/borrado de registros de negocio (Sub-pasada 8): clientes,
      proveedores, productos, transacciones, documentos y fotos ya se
      pueden editar y borrar — antes solo se podía crear y listar.
      `components/DeleteButton.tsx` (primer componente compartido del
      proyecto) confirma antes de ejecutar cualquier borrado.
      `lib/supabase/errors.ts` traduce el error de violación de FK
      (código Postgres `23503`) a un mensaje humano — la RLS ya tenía
      todo listo para esto (`"org members can update"`/`"org admins
      can delete"`, patrón del Paso 5), y la integridad referencial ya
      existente hizo la mayor parte del trabajo pesado: borrar un
      cliente/proveedor con transacciones, o un producto vendido/con
      stock, queda bloqueado automáticamente (antes se veía el error
      crudo de Postgres, ahora un mensaje claro). Transacciones: solo
      se editan `description`/`transaction_date` (no el total ni las
      líneas — eso lo calcula la RPC atómicamente al crear, y
      reabrirlo con pagos ya registrados es un problema de negocio
      aparte); al borrar, `transaction_items`/`payments` se van solos
      por `on delete cascade`. Documentos/fotos: el borrado limpia
      también el archivo del bucket de Storage, no solo la fila.
      Auditoría automática (Paso 9) cubre todo esto sin código extra
      — se confirmó en vivo hasta el cascade de `transaction_items`.
      Verificado en el navegador con las 6 entidades, incluyendo el
      caso de bloqueo por integridad referencial.

- [x] OCR/visión (Paso 14): botón "Extraer datos con IA" en
      `/dashboard/org/[id]/documents` — lee una factura/boleta/recibo
      subida y propone `document_type`/`provider`/`document_number`/
      `issue_date`/`due_date`/`currency`/`total` (columnas nuevas en
      `documents`, sección 16 de la spec). `AIProvider.vision()`
      (`lib/ai/provider.ts`) implementado en `lib/ai/providers.ts` vía
      Gemini (reutiliza `GEMINI_API_KEY`, gratis, sin cuenta nueva —
      `gemini-3.6-flash` ya soporta imágenes). La API de Gemini no
      acepta una URL externa como imagen, así que el servidor descarga
      el archivo desde la signed URL de Storage y lo manda en base64
      (`inlineData`), nunca sale hacia otro lado. Nada se guarda solo:
      el resultado queda en `pending_document_extractions` (mismo
      criterio que `pending_email_previews` de Sub-pasada 5) hasta que
      el usuario revisa/corrige los campos en un formulario y confirma
      — recién ahí se escribe `documents` de verdad (auditoría del
      Paso 9 lo cubre sin código extra). Si el modelo no devuelve JSON
      válido o el documento es ilegible, mensaje honesto en vez de
      inventar un dato (`lib/ai/vision.ts`, mismo criterio de
      `safeReply()`). Deliberadamente no se tocó `create_customer`-style
      duplicidad de facturas todavía — eso es el Paso 15, que ahora
      puede apoyarse en estos campos. Verificado con una factura real
      subida en el navegador.

- [x] OCR/visión — resiliencia y calidad (Sub-pasada 9): el Paso 14
      original dependía únicamente de Gemini, sin respaldo — si se
      agotaba la cuota gratis (20/día) la extracción quedaba
      completamente caída. `callVisionWithFailover` (`lib/ai/providers.ts`)
      agrega una cadena de 3 proveedores: Gemini directo → OpenRouter
      (`google/gemma-4-26b-a4b-it:free`) → OpenRouter
      (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`). Se probaron
      empíricamente 4 modelos de NVIDIA NIM directo (Llama 3.2 90B/11B
      vision, Phi-3 vision, Nemotron nano VL) y ninguno sirvió para OCR
      real (timeouts, rechazo por idioma, 404, o "no puedo ver la
      imagen") — se descartaron con evidencia, no por suposición. Se
      detectó además que Gemini directo y el modelo de Google vía
      OpenRouter comparten la misma infraestructura de fondo ("Google AI
      Studio"), así que ambos caen juntos ante un problema de Google —
      por eso el tercer nivel usa un modelo respaldado por NVIDIA (vía
      OpenRouter) para tener diversidad real de infraestructura, no solo
      un nombre de proveedor distinto. También se corrigieron dos bugs
      de calidad encontrados con facturas reales: fechas en formato
      DD/MM/YYYY (convención peruana) que se leían al revés, y — el más
      importante — el modelo confundía al PROVEEDOR (quien emite la
      factura, en el encabezado) con el CLIENTE (a quien se factura,
      etiquetado "RAZÓN SOCIAL:"/"RUC:"/"DIRECCIÓN:" en el cuerpo del
      documento) porque una factura peruana típica menciona ambas
      empresas; el prompt de extracción ahora explica la diferencia
      explícitamente (`lib/ai/vision.ts`). Se agregó también
      `provider_tax_id` (RUC) e `issue_time` a la extracción, y un botón
      "Registrar como proveedor" que crea el proveedor en la base
      (con teléfono/email/dirección si el documento los trae) sin
      duplicar si ya existe uno con ese nombre. De paso se encontró que
      el campo `address` de `customers`/`suppliers` (existente desde el
      Paso 6) nunca se mostraba ni se podía editar en la interfaz — se
      agregó a las listas y a los formularios de alta/edición de ambas
      entidades. Verificado en vivo con facturas reales.

- [x] Detección de duplicidad (Paso 15): completa el
      pipeline Archivo → OCR → extracción → validación → deduplicación
      → registro (sección 14 de la spec) — hasta acá, confirmar un
      documento solo guardaba metadata en `documents`, nunca creaba el
      gasto real. Ahora, al confirmar una factura/boleta con proveedor
      y total (y moneda PEN — sin soporte multi-moneda todavía en
      `create_transaction`), se resuelve/crea el proveedor y se busca
      un "posible duplicado": mismo proveedor + monto (±0.01) + fecha
      (±3 días) sin documento ya vinculado, siguiendo el criterio de
      la sección 15. Si hay candidato, pantalla "Posible duplicado
      encontrado" con las 3 acciones del spec (Asociar documento /
      Crear nuevo movimiento / Revisar); si no, se crea la transacción
      sola vía la RPC `create_transaction` (Paso 8) y se vincula el
      documento (`linked_entity_id`, ya existente). Nuevo módulo
      `lib/documents/duplicate-matching.ts`. También se cerró un hueco
      de consistencia: `createCustomer`/`createSupplier`/`createProduct`
      (formularios humanos) no chequeaban nombre duplicado, aunque las
      tools del agente IA sí — mismo criterio `.ilike` ahora en los
      tres. Subir el mismo archivo dos veces avisa (por `file_hash`,
      ya existente) sin bloquear la subida.

      **Bug real encontrado probando en vivo** (no solo teórico): al
      subir la misma foto de una factura dos veces, el OCR transcribió
      el nombre del proveedor con una variación mínima entre corridas
      ("LOS POZOS MAVILA" vs "LOS POZOS - MAVILA"), y como la
      resolución de proveedor buscaba por nombre exacto, la segunda
      confirmación no encontró el candidato y creó una transacción
      duplicada. Corregido con dos cambios: (1) nueva señal de
      duplicado por `file_hash` — si es literalmente el mismo archivo
      y ya generó una transacción, es candidato sin importar cómo se
      leyó el proveedor esa vez; (2) la resolución de proveedor ahora
      prioriza el RUC (`provider_tax_id`, estable) sobre el nombre
      (variable entre lecturas de IA). También se corrigió que un
      fallo total de los 3 proveedores de visión mostraba el mensaje
      técnico crudo (`DOMException [TimeoutError]...`) en vez de uno
      amigable. Verificado en vivo: se encontraron y limpiaron (con
      confirmación del usuario en cada paso) una transacción y tres
      proveedores duplicados reales que ese bug ya había generado en
      la base de datos de producción.

- [x] Búsqueda semántica (Paso 16): un solo proveedor de embeddings
      (Gemini `gemini-embedding-001`, 768 dimensiones vía
      `outputDimensionality` — Matryoshka, sin perder calidad
      relevante) — a diferencia del failover multi-proveedor de chat/
      visión, acá no hay alternancia entre modelos: vectores de
      espacios distintos no son comparables entre sí, mezclarlos
      rompería la similitud coseno en silencio. Tablas nuevas
      `document_embeddings`/`photo_embeddings` (pgvector, schema
      `extensions`) + RPCs `match_documents`/`match_photos` (SQL
      plano, sin `security definer`, RLS se aplica solo — mismo
      criterio que `create_transaction`). Se genera un texto natural
      por documento/foto (proveedor, monto, ítems, notas — no OCR
      crudo) y su embedding al confirmar un documento o subir/editar
      una foto — best-effort, nunca bloquea el guardado si Gemini
      falla. Dos formas de buscar: tool nuevo del agente
      (`find_documents`/`find_photos`, mismo patrón que `findSuppliers`)
      y una caja de búsqueda en `/documents` (`<form method="GET">`,
      sin JS de cliente — el Server Component lee `searchParams.q` y
      destaca los resultados arriba de la lista completa, sin
      reemplazarla). Verificado con un caso semántico real contra
      datos de producción: la búsqueda "compra de alimentos y
      productos de panadería" (sin ninguna palabra en común con el
      documento) encontró primero la factura del supermercado
      (similarity 0.65) por sobre facturas de un rubro distinto
      (0.55-0.58) — confirma que es similitud por significado, no
      coincidencia de texto. Aislamiento entre organizaciones
      confirmado. Índice HNSW documentado pero no creado todavía (con
      el volumen actual no aporta nada; se agrega después con `create
      index concurrently` cuando haga falta).

- [x] Dashboard (Paso 17): `/dashboard/org/[id]` (la home de la
      organización) ahora abre con 4 tarjetas KPI (ingresos/egresos/
      utilidad del mes, caja histórica estimada) + un gráfico de
      barras (ingresos vs. egresos, últimos 6 meses) — sin RPC ni
      migración nueva, se agrega todo en server component desde
      `transactions` (volumen chico). Construido con las skills de
      diseño del proyecto: `ui-ux-pro-max` (patrón "Financial
      Dashboard" + "Data-Dense") adaptado al tema propio de la app
      ("Crysis", ámbar/oscuro) en vez de reemplazarlo — único color
      nuevo es verde para utilidad positiva (`core.profit`), las
      pérdidas reusan el rojo-naranja que ya existía. Animación de
      entrada (stagger de tarjetas + barras que crecen) siguiendo
      `apple-design`/`emil-design-eng`: solo `transform`/`opacity`,
      curva `cubic-bezier(0.23,1,0.32,1)`, nunca `ease-in`. Duración
      recortada a propósito (220-260ms, no 400-500ms) porque esta
      página se visita muchas veces por día — autorevisión con el
      criterio de `find-animation-opportunities` ("decenas de veces al
      día → reducir drásticamente la animación"). `prefers-reduced-
      motion` ya se manejaba global (`app/globals.css`), no hizo falta
      tocarlo. Gráfico SVG accesible: cada barra lleva su valor exacto
      en un `<title>`, no depende solo del alto visual. Verificado
      contra una query SQL directa (números coinciden) — dato real: la
      organización de prueba no tiene ingresos todavía, solo egresos,
      así que también se armó el estado vacío ("sin transacciones
      todavía") para cuando una organización recién arranca. El resto
      de los widgets de la sección 11 (inventario, cuentas por cobrar/
      pagar, alertas, proyecciones, campañas, proyectos, tareas,
      reportes) quedan pendientes — dependen de entidades que no
      existen todavía o de pasos posteriores (Paso 19 reportes, Paso
      20 alertas).

- [x] Widgets — inventario y cuentas por cobrar/pagar (Paso 18,
      parcial): 3 tarjetas KPI más en el dashboard, mismo componente
      `DashboardKpiCard`. Inventario suma unidades y valor a costo
      (`inventory.quantity × products.cost`) — sin umbral de "stock
      bajo" porque ese campo no existe en `products` todavía, no se
      inventó un número. Cuentas por cobrar/pagar: saldo pendiente por
      transacción (`total − suma de payments.amount`), separado por
      `type` (income = por cobrar, expense = por pagar); una
      transacción sobre-pagada (saldo negativo, caso real encontrado
      en los datos de prueba) se excluye correctamente de ambos
      conteos en vez de restar donde no corresponde. Verificado contra
      SQL directo antes de dar por bueno. El resto de los widgets de
      la sección 11 (alertas, proyecciones, campañas, proyectos,
      tareas, reportes) sigue pendiente — dependen de entidades que no
      existen todavía o de pasos posteriores.

- [x] Reportes con storytelling (Paso 19): `/dashboard/org/[id]/reports`
      + tool del agente `create_report` — genera un reporte narrativo
      (no solo tablas, sección 23 de la spec) para un período (diario/
      semanal/mensual/trimestral/anual/personalizado), comparado
      contra el período anterior de igual duración. Persistido en
      tabla nueva `reports` (RLS estándar) — no se recalcula en cada
      visita, la narrativa sale de un LLM. Nueva `callTextWithFailover`
      en `lib/ai/providers.ts` (Groq → Gemini → Nemotron): a diferencia
      de los embeddings del Paso 16, texto libre SÍ admite failover
      entre proveedores (no hay problema de "espacio vectorial").
      Prompt con instrucción explícita de no inventar cifras — probado
      en vivo con los datos reales de la organización de prueba (sin
      ingresos, S/170 de egresos en el período): la narrativa marcó
      correctamente la falta de ingresos como el problema central en
      vez de inventar una tendencia positiva, y no fabricó ningún
      porcentaje de variación contra un período anterior en cero.
      Deliberadamente no incluye cuentas por cobrar/pagar ni inventario
      en las métricas del reporte (son "foto de hoy", no algo que
      tenga sentido reconstruir para una fecha pasada sin filtrar
      pagos por fecha — ya están en el dashboard en tiempo real).

- [x] Alertas inteligentes (Paso 20, parcial): `/dashboard/org/[id]/alerts`
      + tool del agente `check_alerts` — acotado a alertas
      **financieras de cuentas por pagar vencidas** (sección 21 de la
      spec pide 9 tipos; el resto — inventario/ventas/clientes/
      documentos/tareas/proyectos/producción — queda fuera porque no
      hay umbral de stock mínimo en `products`, ni entidades de
      tareas/proyectos/producción todavía). Umbrales de días sin pagar
      → prioridad: `<15` sin alerta, `15-29` low, `30-59` medium,
      `60-89` high, `≥90` critical. `lib/alerts/generate.ts` sincroniza
      contra lo que ya existe (`unique(organization_id, type,
      related_entity_id)`) en vez de duplicar en cada regeneración —
      "no enviar demasiadas alertas": crea lo nuevo, escala y
      **reactiva** lo que subió de prioridad aunque el usuario lo haya
      descartado, refresca el mensaje de lo que sigue igual sin tocar
      el descarte, y borra lo que se resolvió (se pagó). El
      "aprendizaje controlado y auditable" que pide la spec se resuelve
      hoy con el descarte + la auditoría automática (Paso 9, sin código
      extra) — nada de ML real todavía, queda documentado como
      pendiente futuro explícito. Verificado en vivo contra datos
      reales: una deuda de 177 días generó `critical`, una de 89 días
      generó `high`, tres de 3-4 días no generaron nada; se probó el
      constraint único (rechaza duplicados), el no-reapertura de un
      descarte con la misma prioridad, la reactivación al escalar de
      prioridad, y se confirmó en `audit_logs` el registro automático
      de cada cambio.

- [x] Tareas + `pg_cron` real (Paso 21, parcial): `/dashboard/org/[id]/tasks`
      + tool del agente `create_task`/`find_tasks`. La app corre solo
      en `localhost` (sin deploy) — `pg_cron` no puede llamar a
      Next.js, así que solo se automatizó lo que es SQL puro sin IA:
      `private.generate_financial_alerts()` (espejo exacto en PL/pgSQL
      de `lib/alerts/generate.ts`, mismos umbrales y mismo criterio de
      no reabrir descartes) corre de verdad todos los días a las 8am
      UTC vía un job de `pg_cron` (`select * from cron.job;` lo
      confirma) — la primera automatización real de todo el proyecto,
      sin depender de que el servidor esté prendido. Tabla `tasks`
      nueva (manual/IA/alerta) con RLS y auditoría estándar. Caso
      concreto de "tarea disparada por evento" sin cron ni IA: una
      alerta financiera **nueva** de prioridad `critical` crea sola
      una tarea vinculada ("Pagar deuda vencida con X"). El sistema de
      `skills` declarativas (sección 9 de la spec) y las tareas
      programadas/recurrentes que si necesitan un LLM (ej. reportes
      automáticos semanales) quedan pendientes explícitos hasta que la
      app tenga una URL pública — recién ahí `pg_net` puede llamar a
      un webhook de Next.js. Verificado en vivo: la función SQL
      reprodujo exactamente las mismas alertas que ya había generado
      la versión TypeScript; se probó el ciclo completo de una tarea
      manual (pendiente → en curso → hecha) y el disparo automático de
      tarea por alerta crítica; auditoría automática confirmada.

- [x] Sistema de memoria (Paso 22, parcial): sección 29 de la spec pide
      4 tipos, con la regla "nunca mezclar memoria privada de un
      usuario con otro". **Memoria empresarial** (ventas/gastos/
      clientes/proveedores/inventario) ya estaba cubierta — son las
      tablas de negocio de siempre, no hubo que construir nada.
      **Memoria de preferencias** (`user_preferences`, nueva) y
      **memoria conversacional** (`chat_messages`, nueva) sí son
      nuevas — a diferencia de casi toda tabla del proyecto (scoped
      solo a `organization_id`), estas dos van scoped a `(user_id,
      organization_id)`: policy `auth.uid() = user_id and
      is_org_member(organization_id)`, mismo criterio que
      `user_integrations` (Sub-pasada 1) pero compuesto con
      pertenencia a la organización. El chat (`app/api/org/[id]/chat/
      route.ts`) era **enteramente efímero** — el historial vivía
      solo en el estado del navegador y se perdía al recargar la
      página; ahora el servidor persiste cada turno y carga el
      historial real de la base en cada request (ya no depende de que
      el cliente mande todo el historial de vuelta). Refactor de bajo
      riesgo: la lógica del turno (con todas sus guardas contra bugs
      reales ya encontrados) se movió a `handleChat()`, que devuelve
      objetos planos en vez de `Response.json` en cada punto — un solo
      lugar de persistencia al final, nada de las guardas se tocó.
      Las preferencias guardadas (período preferido de reportes,
      umbral de gasto que le interesa) se inyectan de verdad en el
      `system` prompt del orquestador — no quedan guardadas sin uso.
      Nuevo tool `set_preference` para guardarlas por chat.
      **Memoria de habilidades** sigue pendiente — depende de la
      entidad `skills` (Paso 9/21), que a su vez necesita la misma
      infraestructura de automatización que falta (app sin URL
      pública). **Limitación de la verificación**: solo existe un
      usuario real en el proyecto todavía, así que el aislamiento
      entre dos usuarios distintos de la misma organización no se pudo
      probar con una segunda cuenta real — se confirmó estructuralmente
      que la policy usa el mismo patrón ya probado en producción
      (`user_integrations`), pero queda como verificación pendiente
      cuando haya un segundo usuario real.

- [x] Deuda técnica resuelta: al explorar el código para el Paso 22 se
      encontró que `profiles.email_signature` se usaba en el código
      (`app/dashboard/integrations/`, `lib/ai/tools/email.ts`) sin
      tener migración en el repo. Al revisar el historial real de
      Supabase aparecieron **3** migraciones aplicadas en producción
      el 2026-08-13 que nunca se habían registrado acá: la columna
      `email_signature`, el bucket `signature-images` (con sus
      policies de storage) y la tabla `pending_email_previews`.
      Documentadas ahora en
      `supabase/migrations/0020_retroactive_email_signature_and_previews.sql`
      con el contenido real (guardas `if not exists`/`on conflict do
      nothing`, no cambia nada del estado actual, solo lo registra).

- [x] Rediseño visual "Núcleo + Consola" fusionado a `main`: rama
      aparte (ya reconciliada contra los Pasos 14-22) con un sistema de
      componentes nuevo — riel de navegación (`OrgShell`), tablero de
      widgets reordenables (`Board`, drag + teclado, FLIP), asistente
      en canvas (`Reactor`), y la Consola de voz del chat. El merge fue
      automático (sin conflictos) porque la rama ya venía preparada
      para converger. Detalle completo en "Tema visual" más abajo,
      sección "Sistema visual Núcleo".

- [x] Freemium básico (Paso 23, sección 30 de la spec): la spec dice
      explícitamente que "los límites exactos deben definirse después
      de medir costos reales" (Paso 28, pendiente) — así que acá se
      mide Y se bloquea, pero con números marcados como provisionales
      en un solo lugar (`lib/freemium/limits.ts`), no definitivos.
      `organizations.plan` (free/pro/business, default `free`) +
      `usage_counters` (mensual, por organización: mensajes de IA,
      llamadas OCR, embeddings, bytes de almacenamiento). Chequeo
      centralizado (`lib/freemium/check.ts` → `checkUsageLimit`) ANTES
      de gastar la llamada real, en los 3 puntos donde la app ya
      consume IA/OCR/storage: el chat (`ai_message`), extracción OCR
      de documentos (`ocr_call`), y subida de documentos/fotos
      (`storage`, por tamaño real del archivo — se agregó la columna
      `file_size`, que no existía). El cupo de miembros se chequea
      dentro de `add_organization_member` (el mismo punto de control
      que ya estaba comentado ahí desde el Paso 4, sección "Alta
      controlada de miembros"). Cambio de plan: no hay pasarela de
      pago en la spec ni en el código — toggle manual para owner/admin
      en `/dashboard/org/[id]/settings` (`update_organization_plan`,
      valida el rol server-side), deja el modelo de datos listo para
      cuando haya cobro real. Fuera de alcance, documentado: tokens
      exactos de IA (los proveedores no devuelven conteo, se cuenta
      "mensajes"), contadores separados para búsquedas/automatizaciones
      (quedan implícitos en `ai_messages`/`ocr_calls` por ahora),
      exportaciones (no existe esa función todavía), y las features
      cualitativas de PRO/BUSINESS que dependen de entidades que no
      existen (proyectos, campañas, múltiples sucursales — Fase 2/3).
      Verificado en vivo contra datos reales: las 3 organizaciones
      reales confirmadas en `plan='free'` por default; se forzó el
      contador de `ai_messages` de una organización real al límite
      exacto del plan FREE (50) vía SQL y se confirmó que la misma
      consulta que hace `checkUsageLimit` calcula el bloqueo
      correctamente (51 > 50), después revertido a 0; políticas RLS de
      `usage_counters` confirmadas estructuralmente (lectura/escritura
      para miembros, borrado solo admin — igual que cualquier tabla de
      negocio del patrón estándar) y `organizations` sin policy de
      UPDATE directa (el cambio de plan solo puede pasar por la
      función controlada). No se pudo probar el flujo completo desde
      el navegador (no puedo iniciar sesión en la app) — se verificó
      que la ruta nueva sirve sin errores de build/consola; el usuario
      tiene pendiente confirmar visualmente el bloqueo real del chat y
      el cambio de plan desde `/settings`.

- [x] Comunidad empresarial (Paso 24, secciones 25-27 de la spec):
      `/dashboard/community`, fuera de cualquier organización (mismo
      patrón standalone que `/dashboard/integrations`). Preguntas,
      recomendaciones y experiencias por categoría (lista fija chica:
      comercio/restaurantes/servicios/construcción/tecnología/salud/
      agro/otro — no una tabla de sectores administrable, no pedida) y
      respuestas. La regla dura de la spec, repetida dos veces
      ("nunca revelar datos privados de una empresa a otra sin
      consentimiento"), se resuelve por **construcción**, no solo por
      policy: `community_posts`/`community_replies` no tienen columna
      `organization_id` ni ninguna referencia a tablas de negocio
      (`suppliers`/`customers`/`transactions`) — un post es texto
      libre que la persona escribe a mano, el consentimiento es
      literal. Primera tabla del proyecto con lectura abierta a
      "cualquier usuario autenticado" (no solo a una organización) —
      documentado como tal a propósito. `author_name` es un snapshot
      al momento de publicar (no un join en vivo a `profiles`, que
      solo es visible entre compañeros de una misma organización
      desde el Paso 4 — abrir esa policy no hacía falta): lo captura
      `private.handle_community_insert()`, `security definer`, mismo
      criterio que el resto de `private.*`. "Motor de conocimiento"
      (sección 26): el orquestador del chat ahora busca en orden
      datos propios de la organización → comunidad → y si no
      encuentra nada, lo dice con honestidad en vez de prometer una
      búsqueda en fuentes externas que no va a pasar (no hay ningún
      proveedor de búsqueda web conectado en el proyecto — prometerlo
      hubiera sido el mismo tipo de bug de confianza ya corregido
      varias veces en este proyecto). Reputación: sin tabla de puntaje
      ni sistema de votos inventado (la spec no detalla ninguna
      fórmula) — queda para cuando haya uso real que la justifique.
      Verificado en vivo: post y respuesta reales insertados
      simulando al usuario real (`set local role authenticated` +
      `request.jwt.claims`), `author_name`/`created_by` confirmados
      correctos, `role anon` confirmado sin acceso (0 filas), sin
      ninguna referencia a tablas de negocio en ningún archivo nuevo
      (grep), servidor sirviendo `/dashboard/community` sin errores.
      El post de prueba se borró después de verificar (dato sintético,
      no real). Fuera de alcance, documentado: comunidades como
      entidad propia con membresía (hoy es una sola comunidad global
      filtrable por categoría), búsqueda semántica de posts (mismo
      patrón de `lib/ai/embeddings.ts`, se puede sumar después),
      búsqueda real en fuentes externas (necesita un proveedor de
      búsqueda web no conectado), moderación/reportar contenido (no
      mencionado en la spec).

- [x] Imágenes en publicaciones de comunidad, tipo carrusel (a pedido
      del usuario, seguimiento del Paso 24): tabla
      `community_post_images` (varias por post, con `position` para el
      orden), bucket público `community-images` — mismo patrón que
      `signature-images` (Sub-pasada 5): el contenido de comunidad es
      visible para cualquiera, así que la imagen tiene que mostrarse
      sin signed URL. Carpeteo por `auth.uid()` de quien sube. Hasta 4
      imágenes por post, 5 MB cada una — límite fijo simple en código,
      **no** ligado a la cuota de Freemium de una organización (la
      comunidad es intencionalmente independiente de cualquier
      organización — no habría cuál organización cobrarle si el
      usuario pertenece a varias). Carrusel simple con scroll-snap de
      CSS, sin librería nueva. Verificado: imagen insertada
      simulando al usuario real, RLS y trigger de `created_by`
      confirmados correctos, dato de prueba borrado después.

- [x] Deploy a Vercel (Paso 25, parte 1): la app ya corre en
      `https://empresa-ai-app.vercel.app` (proyecto Vercel linkeado al
      repo de GitHub, deploy automático en cada push a `main`).
      Verificado en vivo: login/signup/dashboard cargan sin errores,
      Edge TTS (escribe a `/tmp`, efímero en serverless) funciona
      igual que en local. `NEXT_PUBLIC_SITE_URL` y `GOOGLE_REDIRECT_URI`
      actualizadas al dominio real; Redirect URLs de Supabase Auth y
      el Authorized redirect URI de Google Cloud Console actualizados
      también. Esto destraba, de paso, el bloqueo de "app sin URL
      pública" que quedó pendiente desde el Paso 21 (pg_cron con LLM
      sigue fuera de esta pasada, pero ya no está bloqueado por
      infraestructura).

- [x] Canal de mensajería — **Telegram**, reemplaza del todo a
      WhatsApp (Paso 25, parte 2, sección 28 de la spec). Primero se
      construyó sobre WhatsApp: se descartó una propuesta inicial (VM
      + framework de terceros no verificado) porque reemplazaba todo
      el agente/herramientas/memoria/Freemium ya construidos por un
      bot desconectado de los datos reales de la organización, y en
      cambio se conectó como un canal más de entrada al **mismo**
      agente (`handleChat`, exportada desde
      `app/api/org/[id]/chat/route.ts` para reuso). Quedó completo y
      verificado con `tsc`/`get_advisors`, pero **nunca se pudo probar
      en vivo**: al crear la app de Meta for Developers, la cuenta de
      Business del usuario quedó restringida ("prohibited from
      advertising, including app sharing") — apelada, sin fecha cierta
      de resolución.

      Mientras se esperaba, el usuario preguntó por alternativas
      escalables. Se evaluó **Baileys** (librería no oficial que
      emula WhatsApp Web) y se descartó explícitamente: viola los
      Términos de Servicio de WhatsApp, detección típica en 2–8
      semanas, y el baneo es **permanente y sin apelación** — riesgo
      inaceptable para un negocio real con clientes reales. Se optó
      por **Telegram Bot API**: oficial, 100% gratis, sin límite de
      mensajes, sin riesgo de baneo por automatizar. Decisión
      explícita del usuario: reemplazar del todo, no mantener
      WhatsApp en paralelo — `whatsapp_connections` estaba vacía en
      producción (nunca se probó en vivo, justo por el bloqueo), así
      que se borró limpio en vez de dejar código/tabla en desuso
      (migración `0044_telegram.sql`).

      Mismo diseño que tenía WhatsApp, con un solo cambio real: cómo
      se vincula la cuenta. Telegram no tiene un dato como el
      "`wa_id`/`phone_number_id`" de Meta para pegar a mano — el
      patrón nativo es un **deep-link con código de un solo uso**
      (`https://t.me/<bot>?start=<code>`): desde
      `/dashboard/integrations` se genera un código
      (`telegram_link_codes`, vence en 15 minutos), el usuario toca
      "Iniciar" en Telegram, y `app/api/telegram/webhook/route.ts`
      recibe el `/start <code>` y completa el vínculo en
      `telegram_connections` (`chat_id` único → `user_id` +
      `organization_id`, RLS `auth.uid() = user_id`, `organization_id`
      con `on delete cascade` — a diferencia de como estaba
      `whatsapp_connections`, corregido acá siguiendo el mismo
      criterio ya aplicado en la auditoría de FKs de esta sesión). El
      resto es igual: el webhook arma el mismo contexto que el chat
      web (duplicado a propósito, no refactor de esa ruta ya probada),
      chequea Freemium (Paso 23), llama `handleChat` tal cual, persiste
      en `chat_messages`, responde por Telegram (`lib/telegram.ts`).
      `tableToText` se movió a `lib/chat-format.ts` (genérico, no
      específico de ningún canal).

      **Verificado en dos pasadas.** Primero, sin bot real todavía: se
      simuló el payload exacto que manda Telegram contra el webhook
      corriendo en local (`curl` con un `/start <code>` real generado
      en la base) — confirmado que crea la conexión y consume el
      código; un segundo mensaje simulado confirmó que encuentra la
      conexión, pasa el chequeo de Freemium, llama a `handleChat` (se
      guardó la ida y vuelta real en `chat_messages`), y llega hasta
      `sendTelegramMessage` (falla ahí con "TOKEN no configurado",
      esperado en ese momento). Después: bot real creado con
      @BotFather (`@EmpresaAI_BOT`), `TELEGRAM_BOT_TOKEN`/
      `TELEGRAM_BOT_USERNAME` cargadas en Vercel, webhook registrado
      con `setWebhook` contra la URL de producción, y el mismo `/start
      <code>` simulado repetido directo contra
      `https://empresa-ai-app.vercel.app/api/telegram/webhook` —
      confirmó la conexión real en producción. Bug de despliegue en el
      camino: el primer link generado en `/dashboard/integrations`
      salió con `https://t.me/undefined?start=...` — `TELEGRAM_BOT_USERNAME`
      no estaba tomando en el deploy (error del propio deploy en
      Vercel, no del código); corregido por el usuario y confirmado
      **funcionando de punta a punta con una cuenta de Telegram real**.

      **Bug real encontrado en el camino, fuera de esta pasada**: al
      simular el mensaje, Groq devolvió 404 para el modelo
      `llama-3.3-70b-versatile` (deprecado) — el orquestador sí tiene
      failover y recuperó con Gemini, pero el paso de generar la
      respuesta final vía Groq no, y cayó al mensaje genérico de
      error. Afecta también al chat web, no es específico de Telegram.
      Falta actualizar `GROQ_MODEL` a un modelo vigente.

      **Arreglado**: confirmado contra
      [console.groq.com/docs/deprecations](https://console.groq.com/docs/deprecations)
      que `llama-3.3-70b-versatile` fue efectivamente dado de baja el
      16/08/2026 (cayó justo antes de esta pasada, 19/08/2026) — el
      404 en vivo coincide exactamente con esa fecha. Reemplazo
      recomendado por la propia tabla de deprecaciones de Groq:
      `openai/gpt-oss-120b`. `GROQ_MODEL` actualizado en `.env.local`,
      `.env.local.example` y el fallback hardcodeado en
      `lib/ai/providers.ts`/`scripts/diagnostico-ia.mjs` (por si la
      variable de entorno faltara, que no apunten a un modelo ya
      caído). Pendiente replicar en Vercel (producción) — no se pudo
      hacer desde acá: la CLI de Vercel no tenía sesión iniciada en
      esta máquina y loguearse requiere confirmación del usuario.

      **Verificado en vivo, dos formas**: `npm run diagnostico` pasó
      de `✗ Groq MODELO INEXISTENTE` a `✓ Groq FUNCIONA — openai/gpt-oss-120b`;
      y una llamada real al mismo camino que usa `handleChat`
      (`callOrchestrator` → elige `route_to_model` → `callGroq`, con
      el mensaje "Hola, ¿cómo estás?") devolvió una respuesta real de
      Groq en vez de 404 y del mensaje genérico de fallback.

- [x] Migración a Next.js 16 + React 19 (seguridad): resuelve ~20
      vulnerabilidades de severidad alta que reportaba `npm audit`
      sobre Next 14.2.35 (DoS, SSRF, cache poisoning, XSS). Cambios
      mecánicos: `middleware.ts` → `proxy.ts` (convención nueva de
      Next 16, misma lógica de `updateSession`), `params`/
      `searchParams` pasan a ser `Promise` en todas las páginas y
      rutas dinámicas (breaking change de Next 15+, `await`eado al
      inicio de cada función sin tocar el resto de cada página),
      `next.config.js`: `experimental.serverComponentsExternalPackages`
      → `serverExternalPackages`. Verificado: `npm run build` limpio
      (Turbopack, las 33 rutas generadas), `tsc` limpio, dev server y
      navegador sin errores.

- [x] Pruebas automatizadas (Paso 26, sección 40 "Evaluación del
      agente"): no existía ninguna infraestructura de testing en el
      proyecto — Vitest nuevo (ESM nativo, sin la fricción de
      `ts-node` contra `moduleResolution:"bundler"` del `tsconfig`).
      Dos niveles, dos comandos separados:
      - **`npm test`** (Tier A, rápido y gratis): llama las funciones
        reales de negocio (`create_transaction`, `get_inventory_status`,
        `create_task`, `create_report`, y `findDuplicateCandidateTransactions`
        de `lib/documents/duplicate-matching.ts`) contra Supabase real
        — una organización dedicada **"QA · Pruebas automatizadas"**
        (nunca las organizaciones reales), cada test crea sus propios
        registros con sufijo único y los borra en `afterEach`.
        Confirmado en vivo: los 6 tests pasan, y después de correr la
        organización de QA queda en cero filas — sin datos huérfanos.
        **Nota operativa encontrada en vivo** (control maestro, ver
        más abajo): `assertRole` (usado por `getQaOrgContext()` en
        `tests/helpers/qa-org.ts`) necesita una fila real en
        `organization_members` para `QA_USER_ID`/`QA_ORG_ID` — si esa
        fila se borra alguna vez (por ejemplo probando a mano
        `remove_organization_member`/`admin_leave_organization` contra
        el org equivocado), los 6 tests de este archivo empiezan a
        fallar con "No autorizado" sin ningún cambio de código. Se
        encontró y restauró (`insert ... role 'owner'`) durante la
        limpieza de organizaciones de prueba de esta misma pasada;
        confirmado con `npm test` de nuevo en verde.
      - **`npm run test:agent`** (Tier B, opcional, consume cuota real
        de IA): llama al orquestador real (`callOrchestrator`) con el
        mismo prompt/catálogo de herramientas que usa el chat en
        producción (`buildOrchestratorSystem`/`ORG_TOOLS`, extraídas de
        `app/api/org/[id]/chat/route.ts` — antes vivían inline, ahora
        se exportan para reusar el prompt real sin duplicarlo) y mide
        si el agente elige la herramienta correcta ante 6 pedidos en
        español. **Resultado real medido, sin inflar**: 3/6 — el
        modelo dos veces confundió `find_products` con
        `create_transaction`/`get_inventory_status`, y una vez pidió
        aclaración (`ask_user`) en vez de crear la tarea directo pese a
        tener el dato. Es evaluación, no test unitario: documenta una
        línea de base real de precisión del agente, no un checkbox de
        "pasa/no pasa" — mejorarla es trabajo aparte (Pasos 28-29,
        medir costos/corregir), no de este paso.
      De los 10 ejemplos de la sección 40, quedan **fuera de esta
      pasada, documentado**: `find_documents`/`find_photos` (necesitan
      generar un embedding real en cada corrida), detección de
      anomalías (no existe esa tool — `check_alerts` solo cubre deudas
      vencidas), e interpretar factura (OCR, no es una tool del
      catálogo del agente).

- [x] Prueba piloto real: Amaranta Perfumería (Paso 27) — no es una
      tarea de código en sí (spec: "conseguir un negocio real y ver
      qué pasa"), pero reveló una necesidad real de esquema: 2 sedes
      físicas con stock separado, algo que **no existía en absoluto**
      en el proyecto (ni esquema, ni RLS, ni tools, ni UI — confirmado
      con una exploración dedicada). Se construyó **sedes/sucursales**,
      acotado a lo que Amaranta necesita, no la "administración
      avanzada de sucursales" completa que insinúa la spec para el
      plan Business:
      - `locations` (patrón estándar de tabla de negocio) +
        `location_id` **opcional** en `inventory`,
        `inventory_movements`, `transactions` y
        `organization_members.default_location_id`. Nunca `not null`
        — las 3 organizaciones reales que ya existían siguen
        funcionando exactamente igual, sin ningún cambio de UI (el
        selector de sede solo aparece si la organización tiene al
        menos una sede cargada).
      - `unique(organization_id, product_id)` de `inventory` pasó a
        `unique nulls not distinct (organization_id, product_id,
        location_id)` (Postgres 17) — sigue garantizando una sola fila
        de stock por producto en organizaciones sin sedes, y una fila
        por producto y por sede en las que sí las usan. El trigger
        `apply_inventory_movement` (Paso 7b) se actualizó para agregar
        por esa misma clave.
      - Ventas e inventario siguen desacoplados (ya lo estaban):
        `location_id` en `transactions` es solo una dimensión de
        reporte ("qué sede vendió esto"), no dispara ningún descuento
        de stock automático.
      - Tools nuevas `create_location`/`find_locations`; `record_inventory_movement`,
        `get_inventory_status`, `create_transaction` y
        `find_transactions` ganaron `location_id` opcional.
      - UI: `/dashboard/org/[id]/locations` (alta/borrado de sedes),
        selector condicional en el formulario de inventario y en el
        de nueva transacción.
      Verificado en vivo con datos reales: las 3 organizaciones
      existentes confirmadas sin cambios (mismo stock, `location_id`
      en null); organización real **Amaranta Perfumería** creada con
      sus 2 sedes reales (Miraflores, Centro de Lima); stock de un
      producto de prueba separado correctamente por sede (15 vs. 8
      unidades) y dato de prueba borrado después. **Fuera de esta
      pasada, documentado**: los widgets del tablero (Paso 17-18)
      siguen agregando toda la organización, sin desglose por sede
      todavía; permisos de acceso siguen siendo por rol, no por sede
      (un vendedor ve toda la organización, no solo su sede —
      `default_location_id` es solo conveniencia de UI, no
      restricción). Pendiente del usuario: invitar a las 6 personas
      restantes del equipo (dueño/a ya está como owner) — cada una
      necesita crear su cuenta primero, mismo requisito que siempre
      tuvo `add_organization_member`.

- [x] Onboarding conversacional guiado por IA (sección 35 de la
      spec, a pedido del usuario): antes, cualquier login terminaba en
      `/dashboard` con un formulario plano de un solo campo para crear
      la organización. Ahora, si el usuario no tiene ninguna, ve un
      botón "Empezar con IA" que abre `/dashboard/onboarding` — la
      misma experiencia visual de la Consola (Reactor, vúmetro, dock
      de voz), pero conversando para armar el negocio en vez de hablar
      de datos que todavía no existen. El formulario manual queda
      como alternativa chica ("O creála manualmente"), sin eliminarse.
      **Hallazgo real de paso**: `profiles.full_name` existía desde el
      Paso 3 pero nunca se completaba en ningún lado (el signup no
      manda `full_name` en el metadata) — quedaba `null` siempre. Este
      es el primer flujo del proyecto que lo pregunta y lo guarda de
      verdad.
      - `app/api/onboarding/chat/route.ts` (nuevo, sin `[id]` en la
        URL): no reusa `/api/org/[id]/chat` — ese endpoint y
        `AgentContext` exigen `organizationId` obligatorio, y acá
        todavía no existe ninguno. Catálogo propio de 4 tools chicas
        (`ask_user`, `create_business`, `add_location`,
        `finish_onboarding`), ejecutadas directo en la ruta, sin tocar
        `AgentContext` ni aflojarlo para el resto del proyecto.
        Historial de la conversación viaja en el body (no se persiste
        en `chat_messages`: esa tabla exige `organization_id not
        null`, y no vale la pena una tabla nueva para una charla corta
        de una sola vez).
      - `organizations.business_type`/`focus` (nuevas, nullable) —
        texto libre a propósito, los ejemplos de la spec (Restaurante/
        Granja/Tienda) son solo ejemplos, no una lista cerrada.
      - **Bug real encontrado y corregido en vivo**: `organizations`
        no tiene ninguna policy de UPDATE directa (a propósito, desde
        el Paso 23 — solo `update_organization_plan` puede tocarla).
        El primer intento de guardar `business_type`/`focus` con un
        `.update()` directo quedaba bloqueado en silencio por RLS (0
        filas afectadas, sin error) — se corrigió con
        `update_organization_profile`, una función controlada nueva,
        mismo patrón que `update_organization_plan`.
      - **Segundo bug real de confianza encontrado y corregido en
        vivo**: cuando `add_location` no estaba disponible para el
        modelo (organización todavía no verificada), no tenía ninguna
        herramienta correcta para decir "no puedo hacer eso todavía" —
        terminó respondiendo en texto libre **confirmando una sede que
        nunca se guardó** (mismo tipo de bug ya corregido varias veces
        en el chat real). Se corrigió ofreciendo `add_location`/
        `finish_onboarding` siempre, pero devolviendo una respuesta
        honesta desde el código (no desde el prompt) cuando todavía no
        hay una organización real verificada.
      - Verificación de identidad: `add_location` nunca confía en el
        `orgId` que manda el cliente — antes de tocar nada, chequea
        en el servidor que el usuario autenticado sea realmente
        miembro de esa organización (mismo chequeo que `assertRole`
        hace en el resto del proyecto). Probado en vivo con un `orgId`
        falso: la herramienta queda indisponible y la respuesta es
        honesta, no inventa una confirmación.
      Verificado en vivo de punta a punta, dos veces: conversación
      real completa (nombre del dueño → negocio → tipo → foco → sede →
      cierre), confirmando en la base que `organizations.business_type/
      focus`, `profiles.full_name` y `locations` quedaban escritos
      correctamente, y `done:true` con el `orgId` real al final.
      Datos de prueba borrados después (encontrando de paso el bug
      latente ya documentado de la auditoría de `organizations` al
      borrar — sorteado a mano para esta limpieza puntual, sigue sin
      arreglarse de fondo, no hay feature de "borrar organización"
      todavía). **Fuera de esta pasada, documentado**: personalización
      de widgets del tablero según `business_type`/`focus` (sección 36,
      "Personalización automática del HUD") — acá solo se captura el
      dato, listo para usarse ahí.

- [x] Control maestro de plataforma (pedido explícito del usuario,
      Parte A — fuera del orden de la sección 49, priorizado a pedido).
      No existía ningún concepto de admin de plataforma — todo el
      sistema de roles era dentro de una organización. Diseño:
      - `platform_admins(user_id)` — RLS activada, a propósito **sin
        ninguna policy** (deny-by-default, ni el propio admin la lee
        vía cliente normal). Único alta posible: INSERT manual por SQL
        directo — **el perfil no se puede auto-otorgar desde la app**.
      - `am_i_platform_admin()` — única función expuesta sobre esa
        tabla, solo informa sobre uno mismo (nunca filtra quién más es
        admin), gatea `/admin` vía `lib/admin.ts` (`requirePlatformAdmin`,
        mismo patrón que `requireOrg`).
      - **Soft-delete de organizaciones** (`organizations.deleted_at`)
        en vez de `DELETE` real — evita de raíz el bug ya documentado
        de "borrar organización rompe auditoría" (el `on delete cascade`
        de `organization_members` dejaba el propio `audit_logs` de ese
        borrado ilegible para siempre). Con soft-delete la fila nunca
        desaparece, el cascade nunca dispara, y de paso respeta "no
        perder información" (sección 47). Solo un cambio en la policy
        SELECT de `organizations` (`... and deleted_at is null`) alcanzó
        para que una organización borrada deje de aparecer en absolutamente
        todas las pantallas normales, sin tocar ningún otro query del
        proyecto. `soft_delete_organization` (owner/admin de esa
        organización, o control maestro) / `restore_organization` (solo
        control maestro).
      - **"Ver datos de los clientes"**: el control maestro se une como
        **miembro real y transparente** (`admin_join_organization`, rol
        `viewer`, pasa por los triggers estándar, visible en el widget
        Equipo de esa organización como cualquier alta real) — nunca un
        visor aparte que bypasee RLS para leer datos crudos. Con
        `admin_leave_organization` para salir (botón "Salir" en Núcleo,
        visible solo si quien mira es control maestro y está en el
        equipo).
      - `remove_organization_member`: pedido explícito del usuario —
        owner/manager de esa organización (no cualquier "admin"), o
        control maestro. Guarda contra sacar al último `owner` (evita
        organizaciones huérfanas) — verificado en vivo, falla con
        `cannot remove the last owner`.
      - `update_organization_plan` extendida (`or is_platform_admin()`)
        para que el control maestro también pueda cambiar el plan
        contratado de cualquier organización.
      - Panel `/admin` (lista todas las organizaciones, incluidas las
        borradas) y `/admin/org/[id]` (plan, equipo con "Sacar", borrar/
        restaurar) — fuera de `/dashboard`, gateado por
        `requirePlatformAdmin`. Zona de peligro añadida también a
        `/dashboard/org/[id]/settings` (el propio owner puede borrar su
        organización) y botón "Sacar" en el widget Equipo del Núcleo
        (owner/manager).
      Verificado en vivo de punta a punta con datos reales (sembrado
      `platform_admins` con el email real de la sesión): `tsc`/advisors
      limpios; unirse a una organización de prueba como viewer transparente
      (confirmado en el widget Equipo) y salir; borrar una organización de
      prueba y confirmar que desaparece para su dueño **pero el audit_log
      de ese mismo borrado sigue 100% legible** (el bug documentado NO se
      reproduce) — restaurada después; `remove_organization_member`
      probado con los 3 roles reales de la sesión: manager saca a un
      employee (funciona), employee intenta sacar a alguien (`not
      authorized`), owner intenta sacar al único owner (`cannot remove
      the last owner`); `am_i_platform_admin()` confirmado `true`/`false`
      para el usuario correcto en cada caso. **Fuera de esta pasada,
      documentado como Parte B**: matriz de "vistas aprobadas por rol"
      por organización (tabla `org_view_permissions`, editor con
      checkboxes, aplicación en `OrgShell.tsx`) — subsistema propio,
      se planea aparte cuando se retome.

Con esto, las primeras 10 casillas del MVP (sección 41) están
funcionales de punta a punta: auth, organizaciones, clientes,
proveedores, productos, ingresos, egresos, inventario básico,
documentos/fotos (con OCR — casilla 12 también), y auditoría completa
de todos los cambios — con el catálogo de herramientas (10 de negocio
+ 3 de Google), identidad visual unificada, y voz, todo listo para
conectarse en el agente real.

Explícitamente fuera de esta fase (vienen después, cada una con su
propio plan aprobado):

- Verificación de la app OAuth ante Google (necesaria para que
  cualquier cliente real pueda conectar su cuenta sin que lo agreguemos
  a mano como "tester" — trámite de Google, no de código)

- Categorías/unidades (sin UI todavía — por eso esos selectores no
  aparecen en los formularios de producto/transacción)
- Vincular automáticamente egresos con movimientos de inventario
  (decisión de lógica de negocio pendiente)
- Edición de rol / invitación a no-registrados / reseteo de contraseña
  / OAuth social (refinamientos posteriores). Expulsión de miembros y
  borrado/restauración de organizaciones ya se resolvieron (ver
  "Control maestro de plataforma" arriba) — el bug latente del trigger
  de auditoría al borrar una organización quedó sorteado de raíz con
  soft-delete, nunca llegó a arreglarse el trigger en sí porque dejó
  de hacer falta.
- Todo lo demás: reportes, alertas, tareas, memoria, Freemium,
  comunidad, Telegram, y el resto de los widgets de la sección 11
  (alertas, proyecciones, campañas, proyectos, tareas, reportes —
  dependen de entidades que no existen todavía).

(Deduplicación, búsqueda semántica, dashboard y los primeros widgets
—Pasos 15 a 18— ya se hicieron, ver el checklist más abajo — esta
lista quedó desactualizada y se corrigió acá.)

## Checklist consolidado

Dos listas: el "Orden de implementación recomendado" original
(`especificacion_plataforma_empresarial_ai.md`, sección 49, Paso 1 a
30 — acá el Paso 1+2 se hicieron juntos como "Fase 0") y lo que se fue
agregando en el camino sin estar en ese orden original (las
Sub-pasadas, todas dentro del bloque de IA del Paso 11-13).

### A) Orden original (sección 49) — 30 puntos

| # | Punto (spec) | Estado |
|---|---|---|
| 1 | Crear repositorio y arquitectura base | ✅ Avanzado (`Fase 0`) |
| 2 | Configurar Supabase | ✅ Avanzado (`Fase 0`) |
| 3 | Crear autenticación | ✅ Avanzado (`Paso 3`) |
| 4 | Crear organizaciones y miembros | ✅ Avanzado (`Paso 4`) |
| 5 | Crear RLS y aislamiento multi-tenant | ✅ Avanzado (`Paso 5`) |
| 6 | Crear esquema de base de datos | ✅ Avanzado (`Paso 6`) |
| 7 | Ingresos, egresos, clientes, proveedores e inventario | ✅ Avanzado (`Paso 7a`+`7b`) |
| 8 | Storage para documentos y fotografías | ✅ Avanzado (`Paso 8`) |
| 9 | Sistema de auditoría | ✅ Avanzado (`Paso 9`) |
| 10 | API interna de herramientas | ✅ Avanzado (`Paso 10`, 10 herramientas) |
| 11 | Crear agente IA | ✅ Avanzado (`Sub-pasada 4`, orquestador real) |
| 12 | Conectar herramientas del agente con la BD | ✅ Avanzado (`Sub-pasada 4`, 13 herramientas conectadas) |
| 13 | Crear entrada conversacional | ✅ Avanzado (texto + voz, `Sub-pasada 3`+`4`; confirmación real antes de ejecutar, no el pipeline formal de Intent/Entity Detection de la sección 12, pero cumple el objetivo) |
| 14 | OCR/visión | ✅ Avanzado (`Paso 14`+`Sub-pasada 9`, extracción con failover de 3 proveedores y confirmación del usuario) |
| 15 | Deduplicación | ✅ Avanzado (`Paso 15`: registro automático + detección proveedor/monto/fecha/hash de archivo, pantalla "Posible duplicado encontrado" con las 3 acciones del spec) |
| 16 | Búsqueda semántica | ✅ Avanzado (`Paso 16`: embeddings de Gemini, tool del agente + caja de búsqueda en /documents, verificado con caso semántico real) |
| 17 | Dashboard | ✅ Avanzado (`Paso 17`: KPI cards + gráfico de tendencia, construido con skills de diseño/animación) |
| 18 | Widgets | 🟡 Parcial (`Paso 18`: inventario + cuentas por cobrar/pagar; faltan alertas/proyecciones/campañas/proyectos/tareas/reportes — dependen de entidades que no existen todavía) |
| 19 | Reportes | ✅ Avanzado (`Paso 19`: narrativa con storytelling, períodos comparados, tool del agente `create_report`) |
| 20 | Alertas | 🟡 Parcial (`Paso 20`: financieras — cuentas por pagar vencidas, priorizadas, descarte auditado; faltan inventario/ventas/clientes/documentos/tareas/proyectos/producción) |
| 21 | Tareas y habilidades | 🟡 Parcial (`Paso 21`: tareas manual/IA/evento + `pg_cron` real para alertas; skills declarativas y tareas programadas con LLM pendientes hasta tener URL pública) |
| 22 | Memoria | 🟡 Parcial (`Paso 22`: empresarial ya existía, preferencias + conversacional nuevas y en uso real; habilidades pendiente) |
| 23 | Freemium | 🟡 Parcial (`Paso 23`: plan/uso medidos y bloqueados con límites provisionales en los 3 puntos reales de consumo IA/OCR/storage + cupo de miembros; toggle manual de plan sin pasarela de pago; falta probar el flujo completo logueado en el navegador) |
| 24 | Comunidad | 🟡 Parcial (`Paso 24`: preguntas/recomendaciones/experiencias por categoría, separación total de datos privados por construcción, motor de conocimiento en el chat; faltan comunidades con membresía propia, búsqueda semántica y búsqueda externa real) |
| 25 | Canal de mensajería | ✅ Avanzado (`Paso 25`: reemplazado WhatsApp por Telegram tras el bloqueo de Meta — Bot API oficial y gratis; webhook + tablas de conexión + reuso del agente, verificado de punta a punta con una cuenta real de Telegram en producción) |
| 26 | Pruebas automatizadas | 🟡 Parcial (`Paso 26`: Vitest, Tier A — 6 tests deterministas contra Supabase real, todos pasan — y Tier B — evaluación del agente con LLM real, 3/6, línea de base honesta sin inflar; faltan búsqueda semántica, anomalías e interpretar factura, sin tool 1:1 hoy) |
| 27 | Prueba piloto con negocios reales | 🟡 Parcial (`Paso 27`: Amaranta Perfumería, organización real + 2 sedes con stock separado — necesidad real que llevó a construir sedes/sucursales desde cero; falta que las 6 personas restantes del equipo se sumen) |
| 28 | Medir uso, costos, errores y retención | ⬜ Pendiente |
| 29 | Corregir | ⬜ Pendiente |
| 30 | Lanzamiento público | ⬜ Pendiente |

### B) Agregados en el camino (fuera de la sección 49) — 8 puntos

| # | Punto (Sub-pasada) | Estado |
|---|---|---|
| 1 | Conexión de Google por usuario + email/calendario | ✅ Avanzado |
| 2 | Rediseño visual unificado (tema Crysis) | ✅ Avanzado |
| 3 | Voz — infraestructura (STT/TTS) | ✅ Avanzado |
| 4 | Agente orquestador con voz (cierre bloque IA) | ✅ Avanzado |
| 5 | Flujo guiado de correo + firma enriquecida | ✅ Avanzado |
| 6 | Tablas reales en el chat | ✅ Avanzado |
| 7 | Voz gratis — Edge TTS | ✅ Avanzado |
| 8 | Edición/borrado de registros de negocio | ✅ Avanzado |
| 9 | OCR/visión — resiliencia y calidad (failover multi-proveedor, RUC, fixes de extracción) | ✅ Avanzado |
| 10 | Rediseño visual "Núcleo + Consola" (riel, tablero de widgets, Reactor, Consola de voz) | ✅ Avanzado |

### Conteo total (40 puntos)

- **Avanzados: 29** (Pasos 1–17, 19 y 25 de la spec + las 10 Sub-pasadas)
- **Parcial: 8** (Paso 18 widgets, Paso 20 alertas, Paso 21 tareas, Paso 22 memoria, Paso 23 Freemium, Paso 24 comunidad, Paso 26 pruebas, Paso 27 piloto — cada uno con su porción hecha, ver detalle en la tabla)
- **Pendientes: 3** (Pasos 28–30 de la spec)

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
- Claves de proveedores de IA — el orquestador (`lib/ai/providers.ts`)
  prueba, en cadena, `GROQ_API_KEY` → `NVIDIA_API_KEY` →
  `GEMINI_API_KEY` → `MISTRAL_API_KEY` (cada uno con su propia cuota,
  sin depender de OpenRouter). Ver `.env.local.example` para el
  detalle de por qué se descartó OpenRouter y qué proveedores se
  evaluaron.
- Voz: Edge TTS, sin variables de entorno (ver `.env.local.example`).
- `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` — mismos que Crysis (una
  credencial de Google Cloud, varios Redirect URIs). `GOOGLE_REDIRECT_URI`
  propio de empresa-ai. **No hay `GOOGLE_REFRESH_TOKEN` fijo acá** —
  cada usuario conecta su propia cuenta desde `/dashboard/integrations`,
  el token se guarda por usuario en `user_integrations`.
- Invitar usuarios y alta pública mandan el email nativo de Supabase
  tal cual (sin personalizar la plantilla, sin plan Pro) — no hace
  falta ninguna variable de entorno nueva para esto. Ver "Fix real y
  gratis del link de confirmación" más abajo (se probó primero con
  Resend como proveedor aparte; se descartó por el límite de su
  sandbox gratuito).

`.env.local` está en `.gitignore`, nunca se sube al repositorio.

## Tema visual

Paleta ámbar/naranja de Crysis (`core.*` en `tailwind.config.ts`),
aplicada a todo el proyecto **remapeando** los tokens de Tailwind que
el código ya usaba (`gray-500`, `red-600`, `bg-black`/`text-white`,
`border` sin color explícito) en vez de tocar cada página. Reglas
adicionales en `@layer base` de `app/globals.css` (fondo/color del
`body`, color de los links, fondo oscuro de `input`/`select`/
`textarea`). Al escribir código nuevo: seguir usando esos mismos
tokens genéricos (`text-gray-500`, `border`, `bg-black text-white`
para el botón primario) en vez de los colores `core-*` directo, así
todo queda consistente con una sola fuente de verdad en el config.

### Sistema visual "Núcleo"

El rediseño (rama `claude/confirm-stack-ymm2yj`) agrega un sistema de
componentes sobre la paleta existente, sin cambiar ningún color. Vive
en `@layer components` de `app/globals.css` porque el cromo de HUD
(esquinas, halos, ambiente, canvas) no se expresa bien sólo con
utilidades de Tailwind.

**Tipografía — tres roles.** `--font-display` (Orbitron) para
titulares y cifras, `--font-mono` (JetBrains Mono) para etiquetas y
datos tabulares, `--font-body` (Inter) para texto corrido. Ojo:
`font-sans` está remapeado a `--font-body` en el config — sin eso,
Tailwind resolvía su stack por defecto y la fuente de cuerpo nunca se
aplicaba.

**Importes.** `lib/money.ts` es la única fuente de verdad. Nunca
redondear a entero (hay totales con céntimos) y siempre respetar
`transactions.currency` (el default del esquema es `PEN`).

**Rendimiento — dos trampas ya pisadas.** No usar `filter: blur()`
sobre superficies grandes: un degradado radial ya es suave y el blur
costaba ~10 fps. Y no poner `backdrop-filter` en cada tarjeta: detrás
de un widget sólo hay degradados difusos, así que no se ve pero cuesta
~15 fps con una docena en pantalla. Entre las dos, el tablero pasó de
8 a 60 fps.

**Componentes.** `OrgShell` (riel + barra + ambiente), `Board`
(widgets reordenables con FLIP, arrastre y teclado), `Reactor`
(asistente en canvas), `Sparkline`, `TrendChart`, `Icon`, `Field`,
`Page`.

**Los dos gráficos conviven a propósito.** `TrendChart` compara dos
series (ingresos vs. egresos, 6 meses); `Sparkline` muestra la
trayectoria de una serie derivada (saldo acumulado, 30 días). Ninguno
reemplaza al otro. `TrendChart` no se dibuja si hay menos de 3 meses
con movimiento: con menos no hay tendencia que leer.

**Deuda de migración visual encontrada y resuelta por completo**: al
auditar todo el proyecto se encontró que 6 páginas (no solo
`documents/page.tsx`, la única que el README anotaba) habían quedado
con el layout viejo (Tailwind plano, sin riel de navegación, un solo
link "← Organización" para volver) desde antes del rediseño "Núcleo +
Consola": `tasks`, `alerts`, `reports`, `settings`, `preferences` y
`documents`. Las 6 ya están migradas a `OrgShell` + `PageHead` +
`ErrorBanner` + `Panel`/`rows` (mismo idioma que `locations`/
`suppliers`), preservando toda la lógica existente sin tocarla.
`documents/page.tsx` (462+473 líneas — búsqueda semántica, detección
de duplicados, confirmación OCR) se hizo aparte, deliberadamente
último: los `<input>`/`<select>` sueltos del formulario de OCR se
dejaron sin envolver en `Field` a propósito (ya heredan el estilo HUD
del selector global `input, select, textarea` en `globals.css` —
envolverlos hubiera sido un diff mucho más grande para el mismo
resultado visual, más riesgo para nada).

Verificado en vivo, con datos reales (uniéndose como control maestro
a una organización real con documentos — la misma "membresía
transparente" del control maestro, ver más abajo): crear/avanzar/
eliminar tarea, generar alerta, generar reporte, cambiar plan y "Zona
de peligro" de `settings`; y en `documents`, el ciclo completo:
búsqueda semántica, "Extraer datos con IA" (llamada real a Gemini),
el formulario de confirmación con ítems/confianza/contacto del
proveedor prellenado, y "Confirmar y guardar" limpiando la extracción
pendiente — todo funcionando igual que antes, ahora con el riel
completo.

**Bug real encontrado en vivo al limpiar organizaciones de prueba
(no de esta migración — del soft-delete del control maestro, Parte A)
y corregido en el momento**: `/dashboard` y `/dashboard/integrations`
consultan `organization_members` con un join embebido
`organizations(id, name)`. La policy SELECT de `organizations` exige
`deleted_at is null` — pero la fila de `organization_members` sigue
existiendo aunque la organización esté archivada, así que el join
embebido devuelve `organizations: null` para esas membresías. Ninguna
de las dos páginas lo esperaba: `/dashboard` explotaba en el
`.map()` (`Cannot read properties of null (reading 'id')`) apenas el
usuario logueado tenía una organización propia archivada.
**Corregido** filtrando `memberships` a las que tienen `organizations`
no nulo en ambas páginas — en `/dashboard/integrations` esto además
tiene el efecto correcto de sacar las organizaciones archivadas del
selector de "vincular WhatsApp". Encontrado porque se verificó en
vivo *después* de archivar test data real, no solo mirando el código
— recordatorio de por qué la verificación en vivo importa incluso
para cambios que "no deberían" tocar nada.

**Segundo bug real, reportado por el usuario en producción, resuelto
de raíz**: `/dashboard/integrations` daba 500 en Vercel pero nunca
localmente — ni en `next dev` ni en un build de producción real
(`next build && next start`) con los mismos datos, algo que ya de por
sí apuntaba a una diferencia de entorno (Linux en Vercel vs. Windows
local), no a un bug de lógica. Confirmado con los logs reales de
Vercel (el usuario los pegó — esta sesión no tiene acceso directo a
esa cuenta): `Error [ERR_REQUIRE_ESM]: require() of ES Module
.../@exodus/bytes/encoding-lite.js from html-encoding-sniffer.js not
supported`. Causa: `isomorphic-dompurify` (sanitizaba la firma de
correo enriquecida, Sub-pasada 5) usa `jsdom`, y `jsdom` depende de
`html-encoding-sniffer`, que a su vez hace un `require()` de un
paquete puro ESM — algo que Node no permite, sin importar el bundler.
Como el import estaba al tope de `actions.ts` y la página referencia
esa action en un `<form>`, el módulo se cargaba (y explotaba) apenas
se renderizaba la página, no solo al guardar una firma.

Primer intento — marcar `isomorphic-dompurify`/`jsdom` como
`serverExternalPackages` (mismo patrón que `node-edge-tts`/`ws`) —
arregló la carga de la página, pero **guardar una firma real
seguía dando 500**: el problema no era de empaquetado, era que
`html-encoding-sniffer` es intrínsecamente incompatible con este
runtime. **Solución final**: se reemplazó `isomorphic-dompurify` por
`sanitize-html` (usa `htmlparser2`, un parser puro en JS sin DOM
real — evita el problema de raíz en vez de esquivarlo), con la misma
lista de tags/atributos permitidos y el mismo soporte de imágenes
`data:` incrustadas. Verificado en vivo de punta a punta (local y
luego en producción): la página carga, y guardar una firma real con
una imagen embebida en base64 funciona y persiste correctamente.

**Tercer bug real, reportado por el usuario en producción, resuelto**:
el onboarding conversacional con IA repetía en bucle "¿Tenés más de
un local, o es uno solo?" sin importar la respuesta. Causa: la
herramienta `create_business` seguía ofrecida en el catálogo SIEMPRE,
incluso con el negocio ya creado — el modelo (sobre todo cuando el
proveedor primario falla y entra el failover, visible en los logs)
terminaba volviendo a llamarla turno tras turno en vez de avanzar a
`add_location`/`finish_onboarding`. Confirmado en la base: **6
organizaciones duplicadas** creadas una por turno. Mismo patrón de
"honestidad en el código" del resto del onboarding: una vez que hay
un negocio real verificado (`verifiedOrgId`), `create_business` se
saca del catálogo de herramientas — no alcanza con pedírselo por
prompt — más una guarda defensiva en la ejecución por si algún
proveedor la llama igual (nunca crea una segunda organización).
Las 6 duplicadas se archivaron (soft-delete).

**Cuarto bug real, reportado por el usuario**: el control maestro de
plataforma no podía usar "Empezar con IA" — ese botón (y la página
`/dashboard/onboarding`) son a propósito "solo la primera vez" (si ya
tenés alguna organización, no tiene sentido volver a pasar por el
onboarding). Pero el control maestro acumula membresías por diseño
(se une a organizaciones ajenas para verlas por dentro, Parte A del
control maestro) sin que eso signifique que tenga su propio negocio
armado. **Corregido**: tanto `/dashboard` como `/dashboard/onboarding`
consultan `am_i_platform_admin()` y, si es `true`, el onboarding con
IA queda siempre disponible — el criterio "solo la primera vez" sigue
intacto para cualquier usuario normal.

## Control maestro — Parte B (aprobación de owners + vistas por rol)

Pedido explícito del usuario, con 4 decisiones confirmadas de
antemano: el gate de aprobación **reemplaza** el flujo actual (ningún
owner nuevo se activa sin aprobación, se registre solo o lo cree el
control maestro); el alta de equipo (roles que no son owner) sigue
siendo directa; "eliminar permanentemente" solo se habilita sobre una
organización ya archivada; se construye todo junto en una sola pasada.

**Aprobación de owners** (`supabase/migrations/0029`): a propósito NO
se toca `organization_members` para modelar "pendiente" — casi todo
el proyecto asume que "existe la fila = es miembro real". En cambio,
`request_new_organization` (reemplaza a `create_organization` en el
onboarding y en el alta manual) crea la organización pero **no**
inserta la membresía owner — queda en `pending_owner_requests` hasta
que `approve_owner_request`/`reject_owner_request` (solo control
maestro) la resuelvan. Mientras tanto la organización es invisible
para todos vía la RLS existente (nadie es miembro). Rechazar archiva
en vez de borrar (nunca se pierde información). El onboarding y el
alta manual (`app/dashboard/actions.ts`) usan la nueva función;
`OnboardingConsola.tsx` redirige a `/dashboard` (no a la Consola,
que le seguiría rebotando) y `/dashboard` muestra "tu negocio 'X' está
esperando aprobación" (`my_pending_owner_requests`). **Bug real
encontrado en vivo al conectar esto con `add_location`**: esa
herramienta insertaba directo en `locations`, pero esa tabla exige
ser miembro real — con la organización todavía pendiente, quien la
pidió no lo es. Corregido con `request_add_location`, una función
controlada que valida contra `pending_owner_requests` en vez de RLS.

**Vistas por rol** (`org_view_permissions`, sección 36 — la Parte B
que había quedado diferida, se retoma acá): diseño de "denegación
explícita" — la ausencia de fila significa "permitido", evita tener
que sembrar 16 vistas × 6 roles por organización. `owner` nunca se
puede restringir. `set_org_view_permission` (owner/admin de esa
organización, o control maestro) alterna la fila. **Enforcement
real, no solo cosmético**: `lib/org.ts` tiene una nueva
`requireOrgView(orgId, viewKey)` que envuelve `requireOrg`, resuelve
el rol de quien mira y redirige al Núcleo si la vista está denegada
— funciona por URL directa, no solo ocultando el ítem del riel. Las
16 páginas de `app/dashboard/org/[id]/*` (más `chat` y el Núcleo)
pasaron de `requireOrg` a `requireOrgView`; `OrgShell` recibe
`deniedViews` y filtra su propio menú.

**Borrado permanente**: causa de fondo del bug ya documentado
("borrar organización rompe auditoría") resuelta con dos arreglos —
la policy `select` de `audit_logs` ahora también acepta
`is_platform_admin()` (Parte A ya lo dejó listo para esto), y
`hard_delete_organization` exige `deleted_at is not null` (hay que
archivar primero, doble confirmación). **Segundo bug real encontrado
al verificar en vivo**: incluso con la policy arreglada, un `DELETE`
real sobre `organizations` fallaba con `violates foreign key
constraint audit_logs_organization_id_fkey` — la FK bloqueaba el
borrado antes de que la policy de lectura llegara a importar.
Arreglado sacando esa FK (`0032_audit_logs_survive_hard_delete.sql`):
un audit log es, por diseño, un registro de solo-alta que tiene que
sobrevivir a que su organización deje de existir — un `ON DELETE
CASCADE` habría borrado justo lo que se quería preservar.

**Panel de organizaciones** (`/admin`): pasó de tarjetas a una tabla
real (Nombre/Plan/Creada/Archivada/Miembros/Acciones), con "Crear
organización directo" (`admin_create_organization` — para cuando el
control maestro arma un negocio él mismo, ej. en una llamada, sin
pasar por el onboarding con IA) y el botón de borrado permanente
(solo visible sobre organizaciones ya archivadas).

**Rediseño del panel** (reportado por el usuario: "se va con el tema
antiguo" — las 5 pantallas de `/admin` habían quedado en el Tailwind
por defecto, gris sobre blanco, sin relación con el resto de la app):
`components/AdminShell.tsx` (nuevo) replica el mismo esqueleto de
`OrgShell` — riel de navegación, barra superior, capa de ambiente —
pero con acento `--spark` (rojo) en vez de `--amber`: distingue a
simple vista "esto es plataforma completa" de "esto es una
organización". Reemplaza a `AdminNav.tsx` (borrado). Las 5 páginas
(`/admin`, `/admin/org/[id]`, `/admin/users`, `/admin/users/[id]`,
`/admin/tasks`) pasan a usar los mismos componentes que ya usa el
resto del dashboard (`Panel`/`PageHead`/`ErrorBanner`/`Empty` de
`components/Page.tsx`, `Field`, clases `btn-hud`/`rows`/`row`/`chip`/
`label`) en vez de tablas y botones `border rounded` sueltos.
`ViewPermissionsEditor` también se restiló: el checkbox tildado pasa
de fondo negro sólido a el mismo gradiente ámbar que usa
`btn-hud-primary` en el resto de la app.

**Gestión de usuarios** (`/admin/users`, `/admin/users/[id]`): primer
uso legítimo de `lib/supabase/service.ts` fuera del webhook de
WhatsApp — invitar (`auth.admin.inviteUserByEmail`, la persona pone
su propia contraseña), dar de baja/reactivar (`ban_duration`, no hay
"desactivado" nativo en Supabase Auth), editar nombre, y por cada
organización de la persona, cambiar su rol o sacarla
(`admin_set_member_role`/`remove_organization_member`). La
autorización siempre pasa primero por `requirePlatformAdmin()`
(cliente normal, con RLS) — el cliente de service role se crea
recién después, nunca antes.

**Cola de tareas** (`/admin/tasks`): lista `pending_owner_requests`
vía `list_pending_owner_requests()`, con Aprobar/Rechazar. Es el
"Tareas de control maestro" pedido — diseñado para poder sumar otros
tipos de tarea después sin romper nada.

**Editor de la matriz de vistas**: checkboxes rol × vista, no-JS —
cada celda es su propio `<form>` con un botón que hace de checkbox
(mismo patrón que el resto del proyecto, sin JavaScript de cliente).
Vive en dos lugares (`settings` del owner y `/admin/org/[id]` del
control maestro), ambos llaman a `set_org_view_permission`.

Verificado en vivo de punta a punta dos veces — primero por SQL
impersonando usuarios reales (sin sesión de navegador disponible en
el momento), y después con el **navegador real**, ya con toda la UI
de control maestro terminada: creé una organización de prueba desde
"O creála manualmente" en `/dashboard` → apareció "esperando
aprobación" → apareció en `/admin/tasks` → aprobada desde ahí →
recién ahí `/dashboard` mostró la organización con rol `owner` y
siguió mostrando "Empezar con IA" (el owner nunca lo pierde) →
matriz de vistas: denegar "Transacciones" para "Empleado/a" desde
`/dashboard/.../settings` insertó la fila en `org_view_permissions`,
permitir la volvió a borrar (confirmado en la base en ambos sentidos)
→ archivada y borrada permanentemente desde `/admin/org/[id]` — la
organización dejó de existir (`org_still_exists: 0`) y **la
auditoría siguió 100% legible** (5 filas). `tsc`/`npm run build`
limpios en cada tanda.

Nota de la verificación: los botones "Eliminar organización" usan
`confirm()` nativo del navegador (`components/DeleteButton.tsx`), que
la automatización de este entorno no puede aceptar — el archivado y
el borrado final de esta pasada se ejecutaron por SQL impersonando la
sesión real del control maestro (mismo camino que toma el botón,
solo sin el diálogo), no por atajo alrededor de la autorización.

## Control maestro — Parte C (excepciones de vista por usuario + código de agente)

Pedido del usuario sobre la matriz de vistas por rol: en vez de tocar
un rol entero, poder buscar a **una persona puntual** por nombre o
por un código único y ajustarle sus vistas sin afectar a nadie más de
su rol. Dos decisiones confirmadas en el camino: el rol sigue siendo
la base (las excepciones van **encima**, no la reemplazan), y el
"código único" —que no existía— se genera solo, segmentado como
iniciales de la sede del agente + un correlativo (ej. `SSI-001`).

**Código de agente** (`organization_members.agent_code`, migración
0035): trigger `before insert` que arma `PREFIJO-000` — el prefijo
son las iniciales de la sede (`locations.name`, hasta 3 palabras,
sin conectores tipo "de/la/el") si la membresía tiene
`default_location_id`, o las iniciales de la organización si no. El
correlativo es secuencial por organización+sede. Se asigna **una
sola vez** al crear la membresía — no se recalcula si la sede cambia
después, para que un código ya compartido (ej. en un chat de
WhatsApp) no "salte". `default_location_id` existía desde el Paso 27
pero ninguna pantalla lo seteaba — el formulario "Sumar a alguien que
ya tenga cuenta" del Núcleo ahora suma un selector de sede (solo si
la organización tiene alguna cargada). **Bug real encontrado al
verificar en vivo**: el backfill de los miembros ya existentes usaba
`coalesce(initials_of(sede), initials_of(org))`, pero `initials_of`
ya devuelve `'GEN'` internamente cuando no encuentra nada usable —
nunca es `null` — así que el `coalesce` jamás caía al nombre de la
organización y todo el mundo quedaba con `GEN-001`. Corregido con un
`case` explícito (mismo branching que ya usaba el trigger, que sí
estaba bien desde el vamos) en una migración de corrección aparte.

**Excepciones por usuario** (`org_view_user_overrides`, migración
0036): a diferencia de `org_view_permissions` (ausencia de fila =
siempre permitido), acá la fila puede ir en cualquier sentido —
`allowed=true` fuerza visible aunque el rol lo deniegue, `allowed=false`
fuerza oculto aunque el rol lo permita; sin fila, hereda lo que diga
el rol tal cual. `set_org_view_user_override` (mismo criterio de
autorización que `set_org_view_permission`) rechaza si el objetivo es
`owner` (nunca admite excepciones). `requireOrgView` (`lib/org.ts`)
aplica las excepciones propias sobre el set de vistas denegadas por
rol antes de decidir el redirect — mismo lugar donde ya vivía el
enforcement de la Parte B, no un camino aparte.

**Editor**: `components/UserViewOverridesEditor.tsx` — buscador (`?q=`
por nombre, email o código, resuelto server-side, sin JS, mismo
patrón que la búsqueda semántica de `/documents`) + un `<details>`
colapsable por persona encontrada con un botón de 3 estados por vista
(hereda → denegada → permitida → hereda — cada click ya trae el
próximo estado calculado en el server, mismo truco que
`ViewPermissionsEditor`/`DeleteButton`). Vive en `settings` (owner) y
`admin/org/[id]` (control maestro), cada uno con su propia fuente de
miembros — el owner ya podía leer a sus compañeros de organización
vía RLS (migración 0004), sin necesitar una RPC nueva.

Verificado en vivo: sede de prueba creada, miembro sumado desde el
Núcleo con esa sede → `agent_code` salió `SSI-001` correcto; buscar
por `SSI` en el editor encontró a la persona; el ciclo completo
hereda→denegada→permitida→hereda confirmado en la base en cada paso
(vía el formulario real — `requestSubmit()` sobre el propio `<form>`
del navegador, no un atajo de servidor — y luego el resto del ciclo
por SQL impersonando la sesión real, ya que el navegador de este
entorno dejó de responder a mitad de la verificación); poner una
excepción sobre el owner de la organización, rechazado por la RPC
como se esperaba. `tsc`/`npm run build` limpios.

**Bug real de fondo, reportado por el usuario al crear cuentas piloto
de prueba en Amaranta Perfumería** (migración `0045_agent_code_persistent_counter.sql`):
el trigger original calculaba el próximo número con `max(agent_code
EXISTENTE) + 1` — si se borraba la fila con el número más alto
(persona que se va, cuenta eliminada), el siguiente alta recalculaba
sobre lo que quedaba vivo y **podía repetir un código ya usado por
otra persona real**. Un código compartido afuera (WhatsApp/Telegram,
insignia física) pasaría a referirse ambiguamente a dos personas
distintas con el tiempo — pérdida real de trazabilidad, no cosmético.
Arreglado con un contador propio (`private.agent_code_counters`, uno
por organización+sede) que solo avanza, nunca vuelve a leer las filas
vivas de `organization_members`; sembrado con el mayor número visto
tanto en las filas actuales como en `audit_logs` (cubre códigos de
gente que ya se fue, no solo lo que queda hoy). Verificado en vivo
reproduciendo el escenario exacto: se borró el código con el número
más alto de una sede (`M-002`) y se volvió a sumar a la misma
persona — salió `M-003`, no repitió `M-002`.

**Bug real reportado por el usuario, encontrado recién con datos de
verdad**: "Error al eliminar organizaciones — violates foreign key
constraint locations_organization_id_fkey". `hard_delete_organization`
solo se había probado hasta ahora sobre organizaciones prácticamente
vacías (Parte B) — con datos reales, el `DELETE` sobre `organizations`
chocaba contra la FK de `locations`. Al revisar, no era un caso
aislado: de ~24 tablas con `organization_id`, solo 4 tenían
`on delete cascade` (`organization_members`, `chat_messages`/
`user_preferences`, `pending_owner_requests`,
`org_view_permissions`/`org_view_user_overrides`) — las otras 20
(`customers`, `products`, `transactions`, `locations`, `tasks`,
`documents`, etc.) iban a fallar exactamente igual apenas tuvieran
cualquier dato. `audit_logs` es la única excepción a propósito (sin
FK desde la migración 0032 — tiene que sobrevivir). Arreglado en
`0038_hard_delete_cascade.sql`: las 20 tablas pasan a
`on delete cascade`. Verificado en vivo con una organización real
(sede, cliente, producto y tarea sembrados) — `hard_delete_organization`
corrió sin errores y las 5 tablas quedaron en cero.

**"Ver por dentro" también en organizaciones dadas de baja** (pedido
del usuario): antes solo estaba disponible para organizaciones
activas — `admin_join_organization` igual insertaba la membresía
`viewer`, pero la policy `select` de `organizations` exigía
`deleted_at is null` para cualquiera, así que el control maestro
terminaba rebotando a `/dashboard` después de "unirse". Migración
`0039_admin_view_archived_orgs.sql`: la policy ahora permite
`deleted_at is not null` específicamente cuando quien mira es
`is_platform_admin()` — un owner/miembro normal de una organización
archivada sigue sin poder verla, solo se relaja para el control
maestro que ya se unió como viewer. El botón pasa a estar siempre
visible en `/admin/org/[id]` (antes solo si `!org.deleted_at`); en la
tabla de `/admin` las filas archivadas ganan "Gestionar" y "Ver por
dentro" (antes esas filas ni siquiera tenían link a
`/admin/org/[id]`). Sirve para inspeccionar los datos de una
organización antes de decidir restaurarla o eliminarla
permanentemente. Verificado en vivo por SQL impersonando ambas
sesiones: el control maestro pasa a ver la organización archivada
después de unirse; un owner regular de esa misma organización (no
control maestro) sigue sin poder verla — la relajación es exclusiva
del control maestro, no general.

**Dos bugs reportados por el usuario, mismo momento**:

1. *"Se ven todas en blanco. Difícil de trabajar"* — los `<select>`
   heredan el color de texto claro del tema (`app/globals.css`), pero
   el popup nativo de `<option>` no hereda su fondo oscuro (lo pinta
   el navegador/SO aparte) — texto claro sobre blanco, casi
   ilegible. Arreglado con una regla explícita `select option {
   background: var(--panel); color: var(--nucleus); }` — Chrome/
   Firefox/Edge sí la respetan puesta directo en `<option>`, aunque
   ignoren el `background` heredado del `<select>`. Confirmado leyendo
   el estilo computado real en el navegador (el popup nativo no es
   capturable por captura de pantalla automatizada).

2. *"ERROR 3485824322" al eliminar (dar de baja) un usuario* — ese
   número es el "digest" que Next.js le pone a una excepción **no
   controlada** en producción (tapa el mensaje real por seguridad, a
   diferencia de un `{error}` manejado que sí se mostraba como texto
   legible). `createServiceClient()` tira una excepción de verdad si
   falta la env var de la service role, y una falla de red de
   `auth.admin.*` también puede llegar como excepción — ninguna de
   las dos estaba atrapada. `inviteUser`/`banUser`/`reactivateUser`
   (`app/admin/users/actions.ts`) ahora envuelven la llamada en
   `try/catch` y muestran el mensaje real en vez de una pantalla en
   blanco (`redirect()` se llama siempre afuera del `try/catch` —
   atraparlo ahí adentro rompería su propio mecanismo interno). No se
   pudo confirmar la causa de fondo exacta contra los logs de Vercel
   (el proyecto real no apareció en la integración de esta sesión) —
   el arreglo aplicado hace que, sea cual sea la causa, el próximo
   intento muestre el motivo real en vez de un número opaco.

**Eliminar usuarios permanentemente** (pedido del usuario: "Dar de
baja" bloquea el login pero no borra nada — hacía falta la opción de
verdad). `deleteUserPermanently` (`app/admin/users/actions.ts`) llama
a `auth.admin.deleteUser(userId)`. Antes de investigar y programar,
se chequeó qué referencia `auth.users(id)` en todo el esquema — mismo
tipo de bug que ya apareció con `hard_delete_organization` (migración
0038), esta vez sobre usuarios:

- `organizations.created_by`, `reports.created_by` y
  `pending_owner_requests.resolved_by` tenían `on delete no action`
  — un `deleteUser()` real habría fallado apenas la persona hubiera
  creado una organización, un reporte, o resuelto una solicitud de
  owner como control maestro. Pasan a `on delete set null`
  (`0041_delete_user_permanently.sql`) — son solo metadata de "quién
  lo hizo", perder la referencia no rompe nada.
- `organization_members.user_id` ya era `on delete cascade` — pero
  eso significa que borrar a alguien que es **owner** de una
  organización activa la deja sin dueño/a **en silencio**, sin
  ningún error que avise. `admin_user_owned_active_orgs`
  (`0042_admin_user_owned_orgs.sql`) lista esas organizaciones; la
  action bloquea el borrado si la lista no está vacía, con el
  nombre de cada una (hay que reasignar el owner o archivarlas
  primero). También bloquea que el control maestro se borre a sí
  mismo.
- UI: mismo criterio que "eliminar permanentemente" una organización
  — el botón solo aparece si el usuario ya está dado de baja (doble
  confirmación contra un click accidental sobre algo irreversible).

Verificado en vivo con un usuario descartable creado por SQL directo
en `auth.users` (no se tocó ninguna cuenta real): con `reports.
created_by` apuntándolo, un `DELETE FROM auth.users` real corrió sin
error de FK y la columna quedó en `null` — confirma que
`auth.admin.deleteUser()` ya no va a fallar por esto. Con el usuario
como owner de una organización real (borrado apenas terminada la
prueba, sin dejar rastro), `admin_user_owned_active_orgs` la listó
correctamente — confirma que la guarda de "no dejar organizaciones
sin dueño/a" funciona antes de siquiera intentar el borrado.

**Bug real reportado por el usuario, ya en producción**: "Database
error deleting user" al usar "Eliminar permanentemente" sobre una
cuenta real — la verificación de arriba había usado un usuario de
prueba recién creado, que nunca disparó ninguna acción auditada, así
que nunca reprodujo el problema real. El usuario pidió explícitamente
revisar **todos** los procesos que borran o reemplazan datos, no solo
parchear este caso puntual — auditoría completa de toda foreign key
en `delete_rule` `NO ACTION`/`RESTRICT` del schema `public`
(`0043_fix_remaining_delete_blockers.sql`):

- **Causa real, confirmada reproduciendo el error exacto**:
  `audit_logs.user_id` referencia `profiles(id)` con `NO ACTION`.
  `auth.users` cascadea a `profiles` (`on delete cascade`), pero
  cualquier persona que alguna vez disparó una acción auditada —
  básicamente cualquiera que usó la app de verdad, cada INSERT/
  UPDATE/DELETE en una tabla de negocio queda auditado — tiene filas
  en `audit_logs` con su `user_id`, y Postgres no deja borrar
  `profiles` mientras algo la siga referenciando con `NO ACTION`. Por
  eso el usuario de prueba (sin auditoría propia) nunca reproducía
  el bug, y una cuenta real sí. Pasa a `on delete set null` — mismo
  criterio que el resto de las columnas "quién lo hizo" de esta
  pasada: el registro de auditoría tiene que sobrevivir.
- `organization_members.user_id` tenía un segundo FK (redundante)
  hacia `profiles(id)` en `NO ACTION`, además del que ya iba a
  `auth.users` en `CASCADE` — quedaba resuelto por el orden de
  cascada dentro de la misma transacción, pero era un supuesto frágil
  para dejar sin corregir. Alineado a `CASCADE`.
- **Encontrado en la misma auditoría, sin relación al reporte**:
  `tasks.related_alert_id` en `NO ACTION` — la limpieza automática de
  alertas resueltas (`lib/alerts/generate.ts`) nunca chequeaba el
  resultado de su propio `delete()`; con esta FK, una alerta con una
  tarea vinculada nunca se borraba, y el error descartado en silencio
  hacía que quedara "activa" para siempre sin ningún aviso. Pasa a
  `set null` (la tarea conserva su historial) y el `delete()` ahora
  sí registra el error si vuelve a fallar por otra razón.
- Revisados también los `.delete()` de clientes/proveedores/
  productos/transacciones/sedes: ya usan `friendlyDeleteError()`
  (`lib/supabase/errors.ts`) para traducir un `23503` a un mensaje
  legible — ese `RESTRICT`/`NO ACTION` ahí es **intencional** (no se
  puede borrar un producto con historial de transacciones, por
  ejemplo) y ya estaba bien manejado, no es el mismo bug.

Verificado en vivo reproduciendo el error exacto: usuario descartable
con una fila real en `audit_logs` apuntándolo (mismo escenario que
una cuenta real con uso real) → antes de esta migración habría
fallado; después, el `DELETE FROM auth.users` corrió limpio y la fila
de auditoría sobrevivió con `user_id: null`. `tsc`/`npm run build`
limpios.

**Bug real reportado por el usuario**: "Falta token_hash o type" al
abrir el link de invitación de un usuario nuevo. `inviteUserByEmail()`
manda ese correo con la plantilla "Invite user" del dashboard de
Supabase — sin personalizar, el link por defecto (`{{
.ConfirmationURL }}`) apunta al endpoint de verificación **de
Supabase**, no a `/auth/confirm` directo. Personalizar esa plantilla
para que pase `token_hash`/`type` exige plan Pro — no disponible en
este proyecto (probado en vivo: el editor del dashboard pide
upgrade).

**Primer intento (descartado)**: evitar el mailer de Supabase del
todo — `generateLink()` arma el link real sin mandar el correo, y un
proveedor aparte (Resend, plan gratis) lo manda en su lugar. Andaba
para invitaciones y alta pública, pero **sin un dominio propio
verificado, el sandbox gratuito de Resend solo entrega a la dirección
exacta del dueño de la cuenta** — ni siquiera acepta un alias `+` de
esa misma bandeja (confirmado en vivo: "You can only send testing
emails to your own email address"). Bloqueaba invitar o dar de alta a
cualquier persona que no fuera el dueño de la cuenta de Resend —
inaceptable para un producto real. Se descartó.

**Fix real y gratis del link de confirmación**: se confirmó contra la
[documentación oficial de Supabase](https://supabase.com/docs/guides/auth/auth-email-templates)
que la plantilla DEFAULT (sin personalizar, sin plan Pro) sí funciona
— pero no como asumía el código viejo. Cita textual: *"the default
email link will redirect the user after verification to the redirect
URL with the session in the query fragments"*. Es decir: Supabase
valida el token en su propio servidor y recién ahí redirige a nuestro
`redirectTo`/`emailRedirectTo` con la sesión ya armada en el
**fragmento** de la URL (`#access_token=...&refresh_token=...&type=...`),
no en query params — el fragmento nunca se manda al servidor, por eso
`app/auth/confirm/route.ts` (ruta de servidor, buscaba `token_hash`/
`type` en query params) nunca lo iba a poder leer, sin importar qué
parámetro buscara.

Reemplazado por `app/auth/confirm/page.tsx` (**página cliente**, no
ruta de servidor): lee `window.location.hash` con `URLSearchParams`,
llama `supabase.auth.setSession({ access_token, refresh_token })`, y
si `type === "invite"` redirige a `app/auth/set-password/page.tsx`
(pantalla nueva — gap real detectado en el camino: `inviteUserByEmail()`
crea la cuenta sin contraseña por diseño, y no existía ninguna
pantalla para que la persona invitada eligiera la suya; sin esto
quedaba con una sesión de una sola vez, sin forma de volver a entrar).
`inviteUser` (`app/admin/users/actions.ts`) y `signup`
(`app/auth/signup/actions.ts`) volvieron a llamar directo a
`inviteUserByEmail()`/`signUp()` — sin Resend, sin `generateLink()`,
sin límite de destinatarios. `lib/email/resend.ts` se borró y se
desinstaló el paquete `resend`.

**Segundo bug real encontrado al armar esto**: `signUp()` con el
cliente normal de `@supabase/ssr` arma un link de confirmación
distinto — `?code=` en vez de fragmento, porque `@supabase/ssr` usa
PKCE por default. `exchangeCodeForSession()` tiraba "PKCE code
verifier not found in storage" **pese a que la cookie del verifier sí
estaba presente** (confirmado con `document.cookie` en vivo) — una
incompatibilidad real entre cómo `@supabase/auth-js` 2.112 nombra esas
cookies (con un id de "flow" concurrente) y cómo `@supabase/ssr`
0.12.4 (la versión estable más nueva disponible, no desactualizada)
las busca. Se evita del todo forzando `flowType: "implicit"` en
`lib/supabase/server.ts` y `lib/supabase/client.ts` — ningún flujo de
esta app usa `signInWithOAuth` (Google se conecta aparte, ver
`app/api/auth/google/callback`), así que no hay downside real: el
link de confirmación de alta pública vuelve a mandar la sesión en el
fragmento, igual que ya funciona para las invitaciones.

**Verificado en vivo, de punta a punta**: invitación real a una
cuenta de prueba (no la del dueño de la plataforma — ahí es donde
Resend fallaba) → llegó el email nativo de Supabase → clic en el link
→ `/auth/confirm` → `/auth/set-password` → entró al dashboard
autenticado, `auth.users.confirmed_at` seteado. Alta pública: usuario
creado sin confirmar con password ya seteado, igual que antes;
confirmación por email bloqueada en esta pasada por el límite de
envíos del mailer gratis de Supabase (tantas pruebas seguidas gastaron
la cuota) — mismo mecanismo de `/auth/confirm` ya probado end-to-end
por el lado de invitación, pendiente una verificación real más en
producción cuando el límite resetee.

## Patrón de tablas de negocio

Toda tabla de negocio nueva (Paso 6 en adelante: `customers`,
`transactions`, `products`, etc.) debe seguir esta receta para heredar
el aislamiento multi-tenant automáticamente:

```sql
create table public.<tabla> (
  id uuid primary key default gen_random_uuid(),
  -- on delete cascade es obligatorio (bug real, ver Control maestro
  -- Parte C — sin esto, "eliminar permanentemente" una organización
  -- con datos en esta tabla falla). audit_logs es la única excepción
  -- a propósito (sin FK — tiene que sobrevivir al borrado).
  organization_id uuid not null references public.organizations(id) on delete cascade,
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
