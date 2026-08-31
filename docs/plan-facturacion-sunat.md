# Facturación electrónica — integración directa con SUNAT (Opción 4)

Emisión propia de comprobantes electrónicos (factura, boleta, NC/ND) sin
depender de un PSE de terceros como Nubefact. Motor de generación/firma UBL
2.1 con **Greenter** (PHP), corriendo como microservicio Docker aparte del
Next.js (que vive en Vercel), hablado por HTTP interno desde
`lib/sunat/directo.ts`.

No es parte de la numeración de Pasos de
`especificacion_plataforma_empresarial_ai.md` — es una capacidad nueva, se
trackea acá y se referencia desde el README cuando esté operativa.

## Arquitectura

```
Next.js (Vercel)              Cloud Run (o similar)
┌─────────────────┐  HTTP     ┌──────────────────────┐   SOAP/REST   ┌───────┐
│ lib/sunat/       │ ───────▶ │ Greenter (PHP)         │ ────────────▶ │ SUNAT │
│  directo.ts      │          │  - arma XML UBL 2.1    │               └───────┘
│  (ComprobanteProvider)      │  - firma con .pfx      │
└─────────────────┘          │  - envía sendBill/      │
        │                    │    sendSummary/getStatus│
        ▼                    └──────────────────────┘
  Supabase (certificados
  cifrados, credenciales SOL,
  XML/CDR, estado)
```

**Hosting del microservicio**: Google Cloud Run — free tier permanente
(2M requests/mes, scale-to-zero, no cobra en reposo), nativo para
contenedores Docker. Se documenta como variable de entorno
(`GREENTER_SERVICE_URL`) para poder moverlo sin tocar código.

## Plan diario

Cada día termina en un estado verificable (test o prueba manual concreta),
no en "código escrito". Checklist para trackear avance real.

### Día 1 — Fundamentos: contrato + esquema ✅
- [x] `lib/sunat/provider.ts` — interfaz `ComprobanteProvider` (emitir,
      consultar, anular, consultarAnulacion). Nombres espejan el
      esquema ya existente (`emision_estado`, `doc_type`, `cpe_*`) en
      vez de inventar equivalentes propios.
- [x] `lib/sunat/crypto.ts` — cifrado AES-256-GCM en la capa de
      aplicación (`SUNAT_CREDENTIALS_ENCRYPTION_KEY`, 32 bytes en
      base64) para los tres secretos de credenciales SUNAT.
- [x] `lib/sunat/catalogos.ts` — Cat. 03/06/07/51, validación de
      totales con tolerancia de redondeo.
- [x] Migración `organization_sunat_credentials` (RUC lo toma de
      `organizations.ruc`; usuario/clave SOL, certificado .pfx +
      contraseña, todo cifrado salvo el usuario SOL) — RLS solo
      admin/owner, aplicada y verificada en producción.
- [x] Migración de catálogos: `units.sunat_codigo` (Cat.03),
      `transaction_items.sunat_tipo_afectacion_igv` (Cat.07),
      `transactions.sunat_tipo_operacion` (Cat.51) — aplicadas.
- **Test**: `npm run typecheck` limpio; `npm run test` 158/158;
  `tests/unit/sunat-catalogos.test.ts` y `tests/unit/sunat-crypto.test.ts`
  nuevos, todos pasan; migraciones verificadas en Supabase
  (`get_advisors` sin warnings nuevos).

**Hallazgo y desvío del plan** (ver registro de avance abajo): la base
de producción ya tenía un esquema de facturación con **Nubefact**
aplicado directo (sin pasar por git) el 24-25 de agosto —
`organization_billing` con `api_token` en texto plano. Por decisión
del usuario se retiró (tabla vacía, sin código de aplicación
dependiendo de ella) y se reconstruyó para SUNAT directo, reusando lo
reutilizable (`document_series`, `customers.doc_type/doc_number`,
`transactions.emision_estado`/`cpe_*`) en vez de duplicarlo.

### Día 2 — Microservicio Greenter, factura contra beta 🟡
- [x] `services/greenter/` — PHP 8.3 + `greenter/lite` v5.3. Endpoints
      `POST /emitir` (arma UBL 2.1, firma, `sendBill`, devuelve
      XML/CDR/estado), `POST /firmar` (arma y firma sin enviar — para
      debug), `GET /salud`. Autenticado con bearer token compartido
      (`GREENTER_SERVICE_TOKEN`). Contrato documentado en
      `services/greenter/README.md`.
- [x] Dockerfile (`php:8.3-cli-alpine`, multi-stage, `ext-soap`+`zip`,
      escucha en `$PORT` para Cloud Run).
- [ ] Deploy a Cloud Run — **bloqueado en este entorno**, ver abajo.
- **Test**: ⚠️ parcial. Verificado localmente (sin Docker: el CDN de
  capas de Docker Hub está bloqueado por política de egress del
  sandbox) que `InvoiceBuilder`+`SeeFactory`+`CertificateConverter`
  producen un XML UBL 2.1 firmado correcto (RUC, razón social,
  serie-número, montos, `ds:Signature` presente) — vía `/firmar`
  contra un certificado autofirmado de prueba. **No verificado**: el
  build de la imagen Docker ni el envío real `sendBill` contra SUNAT
  beta — `e-beta.sunat.gob.pe` devuelve 403 (bloqueo explícito de
  política de red del sandbox, no un error transitorio; confirmado en
  `/__agentproxy/status`). Detalle completo y qué hace falta para
  destrabarlo en el registro de avance, abajo.

### Día 3 — Integración Next.js → microservicio ✅
- [x] `lib/sunat/directo.ts`:
      `transaccionAComprobante` (mapeo puro tx+items → `Comprobante`,
      con las mismas validaciones que rechazaría SUNAT: factura exige
      RUC, cabecera debe cuadrar con la suma de ítems, moneda
      soportada, serie/número asignados);
      `DirectoProvider` (`ComprobanteProvider` real — carga y
      descifra credenciales, llama al microservicio por HTTP);
      `emitirTransaccion` (orquestación completa: carga tx+items,
      arma el comprobante, emite, sube XML/CDR a Storage
      (`comprobantes/{org}/{tx}.xml` y `-cdr.zip`), actualiza
      `emision_estado`/`cpe_*`/`emision_respuesta`).
- [x] Manejo de error: credenciales/certificado faltante, cabecera
      incoherente, timeout de red — todos con mensaje accionable, la
      transacción queda en `rechazado` con `emision_error` si algo
      falla (nunca en silencio).
- [x] Migración 0057: `organizations.ubigueo/departamento/provincia/distrito`
      (Greenter los exige, no existían) + bucket `comprobantes` en
      Storage (RLS: miembros leen/suben, nadie borra — son documentos
      con retención legal).
- [x] Ajuste al microservicio (Día 2): `/emitir` ahora también
      devuelve `xmlBase64` (antes solo boletaba `cdrBase64`) —
      `getFactory()->getLastXml()`, sin recalcular ni refirmar.
- **Test**: `tests/tools/sunat-directo.test.ts` — 9 tests del mapeo
  puro (sin red), todos pasan; bloque de integración real
  (`DirectoProvider` contra el microservicio) queda con
  `describe.skipIf` hasta que `GREENTER_SERVICE_URL` apunte a un
  deploy real (mismo patrón que `HAY_CREDENCIALES_QA` para Supabase).
  Suite completa: 160/160 unit + 9/9 tools (5 preexistentes salteados
  sin credenciales QA, como siempre en este entorno), typecheck
  limpio.

### Día 4 — Boletas (resumen diario asíncrono) ✅ (código); ⏳ (verificación real)
- [x] Microservicio: `/emitir` enruta boleta → `SummaryBuilder` +
      `sendSummary` (vía `See::send($summary)`) en vez de `sendBill`
      directo — un único punto de entrada, quien llama no distingue.
      Devuelve `{"estado":"pendiente","respuesta":{"ticket":"..."}}`.
      `/consultar-ticket` (nuevo endpoint) usa `getStatus($ticket)`:
      código 98 = sigue pendiente (con el ticket de vuelta, para
      reintentar sin perderlo), 0/99 = resuelto → mismo formato que
      `/emitir` (estado/respuesta/hash/cdrBase64).
- [x] `lib/sunat/directo.ts`: `DirectoProvider.consultar()` implementado
      de verdad (busca el ticket guardado en
      `transactions.emision_respuesta`, llama `/consultar-ticket`);
      `consultarTransaccion()` — orquestación pareja a
      `emitirTransaccion()`, reusa `subirArchivos`, solo actúa si la
      transacción está en `pendiente`.
- **Test**: `SummaryBuilder::construir()` verificado sin red (arma un
  `Summary` válido: correlativo, serie-número con padding a 8
  dígitos, estado '1', montos) — mismo nivel de verificación que el
  Día 2 (`InvoiceBuilder`). El round-trip real contra SUNAT beta
  (emitir boleta → queda "pendiente" con ticket → `consultar()` la
  deja "aceptada") sigue bloqueado por lo mismo que el Día 2: sin
  deploy real, no hay a quién preguntarle — queda como `it.todo` en
  `tests/tools/sunat-directo.test.ts`, gateado igual que el resto
  (`describe.skipIf(!HAY_GREENTER)`).
  Suite completa: 160/160 unit + 9/9 tools nuevos (2 todo), typecheck
  y lint PHP limpios.

### Día 5 — Notas de crédito/débito y anulación ✅ (código); ⏳ (verificación real)
- [x] Microservicio: `NoteBuilder` (nota de crédito/débito —
      `Greenter\Model\Sale\Note`, referencia a la factura/boleta
      original vía `tipDocAfectado`/`numDocfectado`, va por
      `sendBill` síncrono igual que factura — reusa
      `InvoiceBuilder::construirDetalle`/`montoEnLetras`, ahora
      públicos). `/emitir` enruta `nota_credito`/`nota_debito` acá
      automáticamente, mismo punto de entrada.
      `VoidedBuilder` (comunicación de baja —
      `Greenter\Model\Voided\Voided`) + nuevo endpoint `POST /anular`
      — asíncrono como boleta, devuelve ticket, se resuelve con el
      mismo `/consultar-ticket` de siempre.
- [x] `lib/sunat/directo.ts`: `DirectoProvider.anular()`/
      `consultarAnulacion()` implementados de verdad (antes tiraban
      "no implementado"). `comprobanteAPayload` ahora manda los
      campos de nota (`documentoQueModifica*`/`motivo`) al
      microservicio.
      `lib/sunat/catalogos.ts`: `MOTIVO_NOTA_CREDITO`/`MOTIVO_NOTA_DEBITO`
      (Catálogo 09/10, solo los motivos más comunes — mismo criterio
      que Cat.03/06/07 desde el Día 1).
- **Fuera de alcance a propósito**: no se tocó el esquema de
  `transactions` para modelar notas (`document_type` no incluye
  `nota_credito`/`nota_debito` — el check constraint de
  `0044a_venta_real.sql` sigue en boleta/factura/nota_venta/ticket).
  `transaccionAComprobante()` sigue siendo solo para factura/boleta —
  una nota necesita su propio armado (referencia a OTRA transacción,
  no ítems propios) y no hay todavía un caso real de UI/agente que la
  dispare. Cuando lo haya, se decide ahí cómo modelarla — no antes
  (mismo criterio que "Fuera de alcance" del resto del plan).
- **Test**: `NoteBuilder`/`VoidedBuilder` verificados sin red (arman
  objetos válidos con tipoDoc/motivo/referencia correctos — mismo
  nivel que Días 2 y 4). El round-trip real contra SUNAT beta sigue
  bloqueado por lo mismo de siempre — sin deploy, no hay a quién
  preguntarle. 2 `it.todo` nuevos en `tests/tools/sunat-directo.test.ts`.
  Suite completa: 161/161 unit + 9/9 tools (4 todo), typecheck y lint
  PHP limpios.

### Día 6 — Certificados, storage, UI de estado ✅ (código+build); ⏳ (flujo real en navegador)
- [x] Nueva pestaña "Facturación" en `/dashboard/org/[id]/settings/facturacion`
      (owner/admin solo): panel de **datos fiscales** (RUC, razón
      social, ubigeo — hasta hoy no había ninguna UI para esto,
      aunque la RPC `update_organization_fiscal` y las columnas
      existían desde el Día 3; se extendió la RPC — migración 0058 —
      para cubrir ubigueo/departamento/provincia/distrito) y panel de
      **credenciales SUNAT** (usuario/clave SOL + certificado .pfx +
      su contraseña) — se cifran en el server action antes de tocar
      la base (`lib/sunat/crypto.ts`, AES-256-GCM), nunca en texto
      plano. Clave SOL y certificado son opcionales en cada guardado
      (dejar vacío = no cambiarlos, se omiten del upsert en vez de
      pisarse con vacío).
- [x] Panel "Comprobante electrónico (SUNAT)" en la vista de
      transacción — estado (sin emitir/pendiente/aceptado/rechazado),
      error si lo hay, enlaces a XML firmado y CDR (URLs firmadas de
      Storage, 5 min), botón "Emitir a SUNAT"/"Reintentar" (llama
      `emitirTransaccion`) o "Consultar estado" si quedó pendiente
      (llama `consultarTransaccion`) — solo visible para
      factura/boleta, nota_venta/ticket no pasan por SUNAT.
- **Test**: `npm run build` (Next.js/Turbopack) compila limpio con la
  ruta nueva registrada — primera verificación real "en la app" que
  este plan logra, sin depender del deploy bloqueado. No se pudo
  probar el flujo completo en navegador de verdad (sin sesión de
  Supabase autenticada en este sandbox) ni confirmar en vivo que el
  cifrado se guarda bien en la fila — eso sí quedó cubierto
  indirectamente por los tests de `sunat-crypto.test.ts` (Día 1) que
  prueban el mismo cifrado que usan estas acciones.

### Día 7 — Producción
- [ ] Checklist legal: certificado vigente, clave SOL secundaria con
      permiso de facturación electrónica, cambio de ambiente
      beta → producción por variable.
- [ ] Emitir 1 comprobante real de monto bajo con un RUC real de
      prueba controlada.
- **Test**: consulta pública en el portal SUNAT confirma el comprobante
  como válido.

### Día 8 — Hardening (buffer)
- [ ] Reintentos con backoff para fallas de red/timeout de SUNAT,
      alerta si un comprobante queda "pendiente" más de X horas,
      documentación operativa (cómo rotar certificado, cómo leer un
      código de rechazo SUNAT común).
- **Test**: simular caída del microservicio (apagarlo) y confirmar que
  la emisión no se pierde — queda en cola/reintento, no en error mudo.

## Registro de avance

(Se va llenando check-in a check-in — fecha, qué se completó, qué
bloqueó, próximo paso.)

- **2026-08-25**: Plan creado. Decisión: Cloud Run para el microservicio
  (free tier permanente, scale-to-zero). Próximo: Día 1.
- **2026-08-25**: Día 1 completo. Al empezar a migrar encontré que la
  base remota ya tenía `organization_billing`/`document_series`/
  `emision_estado`/`cpe_*` aplicados directo el 24-25 ago (fuera de
  git) — un esquema para **Nubefact**, con `api_token` en texto plano.
  Confirmado con el usuario: fue un error, se descarta la parte
  Nubefact-específica (`organization_billing`, `guardar_credenciales_emisor`,
  `estado_emisor`) y se reusa el resto (provider-agnóstico) para SUNAT
  directo. Migraciones aplicadas en orden: `0052_comprobantes.sql` y
  `0053_emisor_por_organizacion.sql` (sync de lo ya vivo, no
  reejecutadas — solo para que el repo refleje la realidad),
  `0054_retirar_nubefact.sql`, `0055_sunat_directo_credenciales.sql`,
  `0056_sunat_catalogos.sql` (estas tres sí ejecutadas y verificadas).
  `lib/sunat/{provider,crypto,catalogos}.ts` + 2 archivos de test
  nuevos, 158/158 tests pasan, typecheck limpio. Todo commiteado y
  pusheado. Próximo: Día 2 — Dockerfile Greenter, deploy a Cloud Run,
  primera factura de prueba contra SUNAT beta.
- **2026-08-25**: Día 2 — código completo y verificado hasta donde el
  sandbox lo permite; el deploy real queda pendiente de una decisión
  del usuario. Hallazgos de entorno:
  - `e-beta.sunat.gob.pe` está **explícitamente bloqueado** por la
    política de egress de esta sesión (403 en el proxy, no un
    timeout ambiguo). No es algo que se pueda reintentar u
    "hackear" — es una política organizacional.
  - El CDN de capas de Docker Hub (`production.cloudfront.docker.com`)
    también está bloqueado, así que no se pudo construir la imagen
    Docker acá — solo verificar el código PHP directo con `php -S`.
  - Este mismo sandbox NO tiene credenciales reales de GCP
    (`CLOUDSDK_AUTH_ACCESS_TOKEN` es un placeholder sin backend real,
    confirmado probando contra `cloudresourcemanager.googleapis.com`)
    ni `gcloud` instalado — no hay forma de desplegar a Cloud Run
    desde acá aunque la red lo permitiera.
  - Packagist, GitHub y Docker Hub (solo la API, no el CDN de capas)
    sí son alcanzables — por eso `composer install` de Greenter
    funcionó sin problema.
  - Lo que sí se verificó con certeza: la lógica de negocio real
    (armar XML UBL 2.1, mapear el comprobante, firmar con el
    certificado) funciona correctamente — es la parte de mayor riesgo
    técnico y ya está probada.
  - Pendiente y bloqueado en este entorno: build de la imagen Docker,
    deploy a Cloud Run, y el round-trip real contra SUNAT beta. Necesita
    correr desde una máquina/CI con salida a internet normal y
    credenciales GCP reales — ver pregunta al usuario en el chat.
- **2026-08-25 (continuación)**: se destrabó parte de lo anterior —
  se instaló `gcloud` CLI (vía `storage.googleapis.com`, sí
  alcanzable) y se hizo login real como `pmavila.mdy@gmail.com`
  (flujo `--no-launch-browser`, con `unset CLOUDSDK_AUTH_ACCESS_TOKEN`
  para que no pisara el login real). Proyecto elegido: `agentai-505303`
  (billing habilitado, APIs de Cloud Run/Build/Artifact Registry
  habilitadas). `gcloud run deploy --source` permite construir la
  imagen con Cloud Build (en infra de Google, evita el bloqueo local
  de Docker Hub) — pero el comando de deploy en sí quedó **bloqueado
  por el clasificador de auto-mode** (crear un servicio Cloud Run
  público con costo asociado), incluso después de que el usuario
  agregó `.claude/settings.json` con `Bash(gcloud *)` en
  `permissions.allow` y `autoMode.allow`. Confirmado que es un
  guardrail duro (no se levanta con reglas de permiso normales) — no
  se debe seguir intentando rodearlo desde la sesión.
  - **Pendiente real, para retomar**: correr el deploy el usuario
    mismo (comando exacto ya en el chat) desde su terminal o Cloud
    Shell — ahí no hay clasificador de por medio. Proyecto
    `agentai-505303`, región `us-central1`, servicio `greenter-sunat`.
  - Una vez desplegado: pasar la URL + el `GREENTER_SERVICE_TOKEN`
    generado a esta conversación para verificar el round-trip real
    contra SUNAT beta (factura de prueba, RUC `20000000001` / usuario
    `MODDATOS` / clave `moddatos`) y seguir con el Día 3 (integración
    `lib/sunat/directo.ts` ↔ microservicio).
  - Nada de esto bloquea seguir con el resto del plan — el Día 3 en
    adelante no depende de que el deploy ya esté hecho, solo de que
    el contrato HTTP (`services/greenter/README.md`) se mantenga
    estable, y ya está fijado.
  - Usuario pidió pausar la sesión acá para descansar. Retomar
    directo en el Día 3, o en el deploy si el usuario ya lo corrió
    por su cuenta.
- **2026-08-25 (check-in automático)**: verificado antes de empezar —
  el deploy a Cloud Run sigue pendiente (`gcloud run services list`
  en `agentai-505303`/`us-central1` da 0 servicios; sin commits nuevos
  del usuario). No depende del Día 3, así que se avanzó igual. Día 3
  completo (ver arriba). Próximo: Día 4 (boletas, resumen diario
  asíncrono) — o, si el usuario ya corrió el deploy, primero verificar
  el round-trip real contra SUNAT beta con el microservicio ya
  desplegado.
- **2026-08-26 (check-in automático)**: verificado antes de empezar —
  el deploy a Cloud Run sigue pendiente (0 servicios en
  `agentai-505303`/`us-central1`, sin commits nuevos del usuario). No
  bloquea, se avanzó el Día 4 completo (ver arriba). Próximo: Día 5
  (notas de crédito/débito y anulación) — o, si ya hay deploy,
  primero el round-trip real (factura del Día 2/3 y boleta del Día 4)
  contra SUNAT beta antes de seguir sumando código sin verificar
  contra el servicio real.
- **2026-08-27 (check-in automático)**: verificado antes de empezar —
  deploy sigue pendiente (0 servicios, sin commits nuevos del
  usuario). Día 5 completo (ver arriba). **Punto de pausa
  deliberado**: con Días 1-5 hechos, el microservicio ya cubre todo
  el core (factura, boleta, notas, anulación) sin haber tocado nunca
  SUNAT de verdad — seguir sumando código (Día 6, certificados/UI) sin
  haber validado el round-trip real empieza a acumular riesgo en vez
  de reducirlo. Recomendación para el próximo check-in: si sigue sin
  deploy, seguir igual con el Día 6 (UI de certificados no depende de
  esto y sí tiene valor propio verificable en el navegador), pero NO
  Días 7-8 (esos si dependen de producción/hardening real) hasta que
  haya al menos una emisión real confirmada.
- **2026-08-28 (check-in automático)**: verificado antes de empezar —
  deploy sigue pendiente (0 servicios, sin commits nuevos del
  usuario). Día 6 completo, siguiendo la recomendación de ayer (UI de
  certificados no depende del deploy). Novedad: por primera vez en
  este plan hubo verificación real "en la app" —
  `npm run build` compila la ruta nueva sin errores, no solo tests
  aislados. **El punto de pausa sigue en pie y ahora es más fuerte**:
  con Días 1-6 completos, el sistema entero (backend + UI) está
  construido y nunca se probó contra SUNAT real. Próximo check-in: NO
  avanzar a los Días 7-8 (dependen de producción/hardening real) sin
  el deploy — si sigue bloqueado, usar el tiempo para revisar/pulir lo
  ya construido (ej. una pasada de `/code-review` sobre
  `lib/sunat/` y `services/greenter/`) en vez de seguir sumando
  superficie sin verificar.
- **2026-08-29 (check-in automático)**: deploy sigue pendiente (0
  servicios). Siguiendo la recomendación de ayer: en vez de avanzar a
  Días 7-8, corrí `/code-review` sobre `lib/sunat/` y
  `services/greenter/` — validó por completo la decisión de haber
  pausado antes de seguir construyendo. Encontró 6 problemas reales,
  todos corregidos hoy:
  1. **Crítico** — `cargarCredenciales()` nunca mandaba el RUC al
     microservicio (`SeeFactory.php` lo necesita para
     `setClaveSOL()`). Con esto sin corregir, **toda** emisión real
     habría fallado la autenticación SOL contra SUNAT — el bug
     perfecto para no descubrir hasta el peor momento posible (recién
     al probar contra SUNAT real). Corregido con un join a
     `organizations.ruc` en la misma consulta.
  2. Pérdida del ticket de boleta/anulación si `getStatus()` fallaba
     por un corte de red transitorio — dejaba la transacción
     "pendiente" sin ticket, imposible de reconsultar sin arreglo
     manual en la base. Corregido: el ticket se devuelve también en
     ese catch.
  3. El % de IGV quedaba hardcodeado en 18% para TODOS los ítems,
     incluso exonerados/inafectos (con `igv=0` pero `porcentajeIgv=18`
     en el XML) — inconsistencia que SUNAT puede rechazar. Corregido
     y verificado sin red (ítem gravado → 18%, exonerado → 0%).
  4. Errores al subir XML/CDR a Storage se descartaban en silencio —
     un comprobante podía quedar "aceptado" por SUNAT con el archivo
     legal perdido y cero señal de que pasó. Ahora se loguea y se
     agrega a `emision_error` (con lo que trae la variable, no lo
     pisa).
  5. El estado "enviando" no tenía ninguna forma de recuperarse si el
     proceso se cortaba a mitad de la llamada (ej. timeout de
     plataforma) — ni reintento automático ni botón en la UI. Se
     agregó el botón "Reintentar emisión" también para ese estado
     (seguro por la idempotencia de `codigoUnico`).
  6. Duplicación menor: `transaccionAComprobante` reimplementaba la
     regla "factura exige RUC" en vez de reusar
     `documentoValidoParaFactura` de `catalogos.ts`. Corregido.
  Verificado después de cada fix: typecheck limpio, 161/161 unit +
  9/9 tools, lint PHP limpio, `npm run build` compila. Próximo
  check-in: mismo criterio que ayer — sin deploy, no avanzar a
  Días 7-8; con deploy, verificar el round-trip real (y este
  code-review demuestra por qué esa verificación real importa más que
  seguir sumando código).
- **2026-08-30 (check-in automático)**: deploy sigue pendiente (0
  servicios, sin commits nuevos). Corrí `/security-review` sobre todo
  el diff de la rama (Días 1-6) — foco en manejo de credenciales
  SUNAT, autorización de los server actions nuevos y el límite
  Next.js↔microservicio. Sin hallazgos de confianza ≥8/10: la
  autorización real la hace RLS (no el código del action) en los
  cuatro puntos sensibles (`saveSunatCredentials`, `updateFiscalData`,
  `emitirComprobante`, `consultarComprobante`) — verificado que
  `createClient()` usa la clave publishable + sesión del usuario, no
  `service_role`, y que `organization_sunat_credentials` tiene las 4
  policies admin-only. Cifrado, ausencia de SQL dinámico, ausencia de
  `dangerouslySetInnerHTML` — todo limpio. Detalle completo en el
  chat de esa fecha (no se repite acá). Próximo: mismo criterio, sin
  deploy no avanzar a Días 7-8.
- **2026-08-31 (check-in automático)**: deploy sigue pendiente (0
  servicios). El Día 5 (notas de crédito) solo tenía verificación de
  "el objeto PHP se arma sin tirar excepción" — a diferencia de
  factura/boleta (Días 2/4), nunca se comprobó que produzca un XML
  UBL 2.1 firmado válido de punta a punta. Se cerró esa brecha hoy:
  se armó y firmó una nota de crédito, una comunicación de baja y un
  resumen de boleta reales — no solo "el objeto PHP se construye",
  sino el XML UBL 2.1 final producido por `See::getXmlSigned()`
  (firma real incluida, `ds:SignatureValue` presente en las tres).
  Confirmado en el XML de la nota: `<cbc:ReferenceID>F001-00000001</cbc:ReferenceID>`,
  `<cbc:ResponseCode>06</cbc:ResponseCode>`,
  `<cbc:Description>Devolución total</cbc:Description>` — la
  referencia a la factura original y el motivo quedan exactamente
  como se armaron. Con esto los Días 2, 4 y 5 quedan en el mismo
  nivel de verificación (XML firmado real) — solo el round-trip
  contra SUNAT sigue pendiente del deploy, igual en los tres.
  Próximo check-in: mismo criterio — sin deploy, no avanzar a
  Días 7-8.
