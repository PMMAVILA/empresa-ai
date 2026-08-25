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

### Día 1 — Fundamentos: contrato + esquema
- [ ] `lib/sunat/provider.ts` — interfaz `ComprobanteProvider` (emitir,
      consultar, anular).
- [ ] Migración: `organization_sunat_credentials` (certificado digital
      cifrado, contraseña del .pfx cifrada, usuario SOL, clave SOL
      cifrada, RUC, modo beta/producción) — una fila por organización,
      RLS solo admin/owner.
- [ ] Migración: columnas de catálogo SUNAT en `transactions`/
      `transaction_items` que faltan (tipo doc. identidad cliente Cat.06,
      unidad de medida Cat.03, tipo de afectación IGV Cat.07, tipo de
      operación Cat.51) + columnas de resultado (`sunat_estado`,
      `sunat_xml_path`, `sunat_cdr_path`, `sunat_hash`,
      `sunat_response_code`).
- **Test**: migraciones aplican limpio en Supabase; `npm run typecheck`
  pasa; test unitario del mapeo de catálogos con datos de ejemplo
  (`tests/unit/sunat-catalogos.test.ts`).

### Día 2 — Microservicio Greenter, factura contra beta
- [ ] Dockerfile PHP + Greenter, endpoint `POST /emitir` (recibe JSON,
      arma UBL 2.1, firma con certificado de prueba SUNAT, hace
      `sendBill`, devuelve XML/CDR/estado).
- [ ] Deploy a Cloud Run, URL de prueba.
- **Test**: emitir 1 factura de prueba contra SUNAT beta con el RUC/
  certificado de pruebas SUNAT (`20000000001` o equivalente del
  ambiente MODDATOS) y obtener CDR con estado aceptado. Prueba manual
  documentada con captura del CDR.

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
