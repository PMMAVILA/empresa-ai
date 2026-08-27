# Microservicio Greenter — emisión SUNAT directa

PHP + [Greenter](https://greenter.dev/) (`greenter/lite`). Arma un XML
UBL 2.1, lo firma con el certificado digital de la empresa y lo envía
a SUNAT. Corre aparte del Next.js principal (Vercel no ejecuta PHP) —
ver `docs/plan-facturacion-sunat.md`.

## Por qué existe este servicio separado

Vercel/Next.js no puede correr PHP. Este microservicio es el único
punto del sistema que sabe de UBL, firma XMLDSig y el protocolo SOAP
de SUNAT — `lib/sunat/directo.ts` (Next.js, Día 3) le habla por HTTP
y no necesita saber nada de eso.

## Endpoints

Todos requieren `Authorization: Bearer $GREENTER_SERVICE_TOKEN`
(token compartido, este servicio no es de cara al público).

- `GET /salud` — liveness check, sin lógica de negocio.
- `POST /emitir` — arma, firma y envía el comprobante a SUNAT. Un
  único punto de entrada para factura, boleta y nota de crédito/débito
  — internamente boleta se enruta a un resumen diario (RC) en vez de
  `sendBill` directo (SUNAT lo exige así), notas van por `sendBill`
  igual que factura; quien llama no necesita saber la diferencia.
- `POST /firmar` — arma y firma, **sin enviar** a SUNAT. Para debug y
  para probar el pipeline de construcción del XML sin depender de la
  red hacia SUNAT (útil en entornos con egress restringido). Solo
  factura/boleta/nota directa, no resumen ni baja.
- `POST /consultar-ticket` — consulta el estado de un ticket SUNAT (el
  que devuelve `/emitir` para una boleta, o `/anular`, en
  `respuesta.ticket`). Body: `{ "credenciales": {...}, "ticket": "..." }`.
- `POST /anular` — comunicación de baja: anula una factura/boleta ya
  aceptada por SUNAT (a diferencia de una nota de crédito, que
  corrige el monto sin borrar el comprobante). Asíncrona, devuelve
  ticket igual que una boleta. Body:
  `{ "credenciales": {...}, "empresa": {...}, "tipoDocumento": "factura"|"boleta", "serie": "F001", "numero": 1, "motivo": "..." }`.

### Body de `/emitir` y `/firmar`

```json
{
  "credenciales": {
    "ambiente": "beta" | "produccion",
    "ruc": "20000000001",
    "solUsuario": "...",
    "solClave": "...",
    "certificadoPfxBase64": "...",
    "certificadoClave": "..."
  },
  "empresa": {
    "ruc": "...", "razonSocial": "...", "nombreComercial": "...",
    "direccion": "...", "ubigueo": "...", "departamento": "...",
    "provincia": "...", "distrito": "..."
  },
  "comprobante": {
    "tipo": "factura" | "boleta" | "nota_credito" | "nota_debito",
    "serie": "F001", "numero": 1,
    "tipoOperacion": "0101",
    "fechaEmision": "2026-08-25",
    "moneda": "PEN",
    "clienteTipoDocumentoSunat": "6",
    "clienteNumeroDocumento": "...",
    "clienteDenominacion": "...",
    "clienteDireccion": "...",
    "clienteEmail": "...",
    "totalGravada": 100.00, "totalExonerada": 0, "totalInafecta": 0,
    "totalIgv": 18.00, "total": 118.00,
    "codigoUnico": "...",
    "items": [{
      "codigo": "...", "descripcion": "...", "cantidad": 2,
      "unidadMedidaSunat": "NIU", "valorUnitario": 50.00,
      "precioUnitario": 59.00, "subtotal": 100.00,
      "tipoAfectacionIgv": "10", "igv": 18.00, "total": 118.00
    }]
  }
}
```

Solo para `tipo: "nota_credito"`/`"nota_debito"`, el `comprobante`
lleva además `documentoQueModificaTipo` (`"factura"`|`"boleta"`),
`documentoQueModificaSerie`, `documentoQueModificaNumero` y `motivo`
(Catálogo 09 nota de crédito / 10 nota de débito — ver
`MOTIVO_NOTA_CREDITO`/`MOTIVO_NOTA_DEBITO` en `lib/sunat/catalogos.ts`)
— los cuatro obligatorios ahí, ignorados para factura/boleta.

Nota: `clienteTipoDocumentoSunat` ya viene con el código SUNAT (Cat.
06), no el `doc_type` legible de la base (`ruc`/`dni`/...) — el mapeo
(`CATALOGO_06_POR_DOC_TYPE`) vive en `lib/sunat/catalogos.ts`, en el
lado Next.js. Este servicio no conoce el esquema de la base de datos,
solo códigos SUNAT.

### Respuesta

Mismo vocabulario que `EstadoEmision`/`ResultadoEmision` en
`lib/sunat/provider.ts`:

```json
{
  "estado": "aceptado" | "rechazado" | "pendiente",
  "respuesta": { "codigo": "0", "descripcion": "...", "notas": [] },
  "hash": "...",
  "xmlBase64": "...",
  "cdrBase64": "...",
  "error": "..."
}
```

`xmlBase64` viene siempre que se llegó a firmar, aceptado o no — un
rechazo también necesita quedar auditable con el XML que se envió.
Excepción: el resumen de boletas no expone XML por `/emitir` — solo
queda accesible después, vía `/consultar-ticket`, junto con el CDR.

`/firmar` devuelve `{"estado": "pendiente", "xmlBase64": "..."}` — es
un XML firmado pero nunca enviado, así que nunca es "aceptado".

Una boleta recién emitida vuelve `{"estado": "pendiente", "respuesta": {"ticket": "..."}}`
— ahí no hay CDR todavía, SUNAT la está procesando. `/consultar-ticket`
con ese mismo ticket devuelve `"pendiente"` (con el ticket de vuelta,
para reintentar) mientras sigue en proceso, o `"aceptado"`/`"rechazado"`
con el CDR ya resuelto.

## Alcance actual (Día 5)

Factura/boleta/nota de crédito/débito al contado — sin descuentos,
cargos, percepción, detracción ni guía embebida. Boletas van por
resumen diario de una sola boleta por resumen (agrupar varias en un
mismo RC es una optimización de volumen, no un requisito). La
comunicación de baja solo cubre factura/boleta (una nota de crédito
corrige el monto sin necesitar baja). Guías de remisión no están
contempladas — SUNAT las mueve por una API REST distinta, no por este
protocolo SOAP.

## Verificado / no verificado en este entorno

Este servicio se escribió y se probó dentro de una sesión de Claude
Code con egress de red restringido por política (no es una limitación
del código, es del sandbox donde se desarrolló):

- ✅ **Verificado**: `InvoiceBuilder` + `SeeFactory` +
  `CertificateConverter` producen un XML UBL 2.1 bien formado,
  firmado (`ds:Signature`/`ds:SignatureValue` presentes), con RUC,
  razón social, serie-número y montos correctos — probado con
  `php -S` directo (sin Docker) contra un certificado autofirmado de
  prueba, vía `/firmar`.
- ⛔ **No verificado acá**: el build de la imagen Docker (el CDN de
  capas de Docker Hub, `production.cloudfront.docker.com`, está
  bloqueado por política de egress del sandbox) y el envío real
  `sendBill` contra SUNAT beta (`e-beta.sunat.gob.pe` da 403 —
  bloqueo explícito de política, no un error transitorio). Ambos
  deberían funcionar en un runner de CI o máquina con salida a
  internet normal — el código no depende de nada específico del
  sandbox.

## Variables de entorno

- `GREENTER_SERVICE_TOKEN` — token compartido para autenticar las
  llamadas desde Next.js. Requerido, sin default.
- `PORT` — puerto de escucha (Cloud Run lo inyecta). Default `8080`.
