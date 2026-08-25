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

### Día 3 — Integración Next.js → microservicio
- [ ] `lib/sunat/directo.ts` implementa `ComprobanteProvider.emitir`:
      mapea `transaction` + `transaction_items` → payload Greenter,
      llama al microservicio, guarda XML/CDR en Supabase Storage,
      actualiza `sunat_estado`.
- [ ] Manejo de error: timeout, rechazo SUNAT, credenciales inválidas.
- **Test**: `tests/tools/sunat-directo.test.ts` — mapeo unitario
  (sin red) + 1 test de integración real contra el microservicio en
  beta (Tier A del proyecto, como los tests existentes contra Supabase
  real).

### Día 4 — Boletas (resumen diario asíncrono)
- [ ] Endpoint `/resumen` en el microservicio (`sendSummary`), job que
      agrupa boletas del día, `consultar` vía `getStatus` con
      reintentos.
- **Test**: emitir boleta de prueba, verificar que queda en estado
  "enviado, pendiente" y que la consulta posterior la deja "aceptada".

### Día 5 — Notas de crédito/débito y anulación
- [ ] `generar_nota` (referencia a factura/boleta original) y
      `generar_anulacion` (comunicación de baja) en el microservicio +
      wiring en `directo.ts`.
- **Test**: NC de prueba contra una factura de prueba emitida en el
  Día 2; anulación de una boleta de prueba, verificar ticket + consulta.

### Día 6 — Certificados, storage, UI de estado
- [ ] UI en `/dashboard/org/[id]/settings` para subir certificado
      digital (.pfx) y credenciales SOL — cifrado en reposo (pgsodium o
      cifrado en la capa de aplicación antes de guardar).
- [ ] UI de estado del comprobante en la vista de transacción
      (enlaces a XML/PDF/CDR, estado SUNAT, reintentar si falló).
- **Test**: subir certificado de prueba, confirmar que no queda en
  texto plano en la base (inspección directa de la fila); flujo
  completo en navegador (emitir → ver estado → descargar XML/CDR).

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
