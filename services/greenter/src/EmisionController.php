<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Response\BillResult;
use Greenter\Model\Response\StatusResult;
use Greenter\See;

/**
 * Orquesta un request de emisión: arma el documento (Invoice para
 * factura, Summary/resumen diario para boleta — SUNAT exige el
 * asíncrono para boletas), lo firma y (salvo modo "firmar") lo envía
 * a SUNAT. La respuesta espeja ResultadoEmision de
 * lib/sunat/provider.ts — mismo vocabulario en los dos lados de la
 * llamada HTTP. /emitir es un único punto de entrada — quien llama
 * (lib/sunat/directo.ts) no necesita saber que boleta y factura
 * toman caminos distintos adentro.
 */
final class EmisionController
{
    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function emitir(array $payload, bool $soloFirmar = false): array
    {
        foreach (['credenciales', 'empresa', 'comprobante'] as $campo) {
            if (!isset($payload[$campo])) {
                return $this->errorValidacion("falta el campo \"$campo\" en el request");
            }
        }

        $tipo = $payload['comprobante']['tipo'] ?? null;

        if ($tipo === 'boleta') {
            return $this->emitirBoletaPorResumen($payload);
        }

        try {
            // Factura y nota de crédito/débito van por el mismo
            // camino síncrono (sendBill) — solo cambia qué clase de
            // Greenter se construye. Note implementa DocumentInterface
            // igual que Invoice, así que see->send()/getXmlSigned()
            // no distinguen.
            $invoice = in_array($tipo, ['nota_credito', 'nota_debito'], true)
                ? NoteBuilder::construir($payload['empresa'], $payload['comprobante'])
                : InvoiceBuilder::construir($payload['empresa'], $payload['comprobante']);
        } catch (\Throwable $e) {
            return $this->errorValidacion('comprobante mal formado: ' . $e->getMessage());
        }

        try {
            $see = SeeFactory::construir($payload['credenciales']);
        } catch (\Throwable $e) {
            return $this->errorValidacion('credenciales inválidas: ' . $e->getMessage());
        }

        if ($soloFirmar) {
            try {
                $xml = $see->getXmlSigned($invoice);
            } catch (\Throwable $e) {
                return [
                    'estado' => 'rechazado',
                    'error' => 'no se pudo firmar el XML: ' . $e->getMessage(),
                ];
            }

            return [
                'estado' => 'pendiente',
                'xmlBase64' => base64_encode((string) $xml),
            ];
        }

        try {
            $result = $see->send($invoice);
        } catch (\Throwable $e) {
            // Red caída, timeout de SUNAT, etc. — no es un rechazo
            // definitivo, se puede reintentar (ver Día 8, backoff).
            return [
                'estado' => 'pendiente',
                'error' => 'no se pudo contactar a SUNAT: ' . $e->getMessage(),
            ];
        }

        // getLastXml() no reconstruye ni refirma — send() ya lo dejó
        // cacheado en el factory (ver FeFactory::send/getXmlSigned).
        // Se guarda siempre, haya aceptado SUNAT o no: un rechazo
        // también necesita quedar auditable con el XML que se envió.
        $xmlFirmado = $see->getFactory()->getLastXml();

        return $this->formatearResultado($result, $xmlFirmado);
    }

    private function formatearResultado(?BillResult $result, ?string $xmlFirmado): array
    {
        $xmlBase64 = $xmlFirmado === null ? null : base64_encode($xmlFirmado);

        if ($result === null || !$result->isSuccess()) {
            $error = $result?->getError();

            return [
                'estado' => 'rechazado',
                'respuesta' => $error === null ? null : [
                    'codigo' => $error->getCode(),
                    'mensaje' => $error->getMessage(),
                ],
                'error' => $error?->getMessage() ?? 'SUNAT rechazó el comprobante sin detalle',
                'xmlBase64' => $xmlBase64,
            ];
        }

        $cdr = $result->getCdrResponse();

        return [
            'estado' => $cdr !== null && $cdr->isAccepted() ? 'aceptado' : 'rechazado',
            'respuesta' => $cdr === null ? null : [
                'codigo' => $cdr->getCode(),
                'descripcion' => $cdr->getDescription(),
                'notas' => $cdr->getNotes(),
            ],
            'hash' => $cdr?->getId(),
            'xmlBase64' => $xmlBase64,
            'cdrBase64' => $result->getCdrZip() === null ? null : base64_encode($result->getCdrZip()),
        ];
    }

    /**
     * Boletas van por resumen diario (RC), no por sendBill directo —
     * SUNAT devuelve un ticket, no un CDR inmediato. El estado real
     * se sabe recién con consultarTicket() (Día 4: alcance de un
     * resumen por boleta; agrupar varias en un solo RC es
     * optimización de volumen para cuando el caso real lo pida).
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function emitirBoletaPorResumen(array $payload): array
    {
        try {
            // El correlativo del resumen (no confundir con el de la
            // boleta) — mientras sea un resumen por boleta, el propio
            // número de la boleta sirve de correlativo único.
            $correlativo = (string) $payload['comprobante']['numero'];
            $summary = SummaryBuilder::construir($payload['empresa'], $payload['comprobante'], $correlativo);
        } catch (\Throwable $e) {
            return $this->errorValidacion('resumen mal formado: ' . $e->getMessage());
        }

        try {
            $see = SeeFactory::construir($payload['credenciales']);
        } catch (\Throwable $e) {
            return $this->errorValidacion('credenciales inválidas: ' . $e->getMessage());
        }

        try {
            $result = $see->send($summary);
        } catch (\Throwable $e) {
            return [
                'estado' => 'pendiente',
                'error' => 'no se pudo contactar a SUNAT: ' . $e->getMessage(),
            ];
        }

        if ($result === null || !$result->isSuccess()) {
            $error = $result?->getError();

            return [
                'estado' => 'rechazado',
                'respuesta' => $error === null ? null : ['codigo' => $error->getCode(), 'mensaje' => $error->getMessage()],
                'error' => $error?->getMessage() ?? 'SUNAT rechazó el resumen sin detalle',
            ];
        }

        // getTicket() — todavía no hay CDR, solo el ticket para
        // consultar después. "pendiente" es el estado correcto acá:
        // no es un fallo, es el flujo normal de boletas.
        return [
            'estado' => 'pendiente',
            'respuesta' => ['ticket' => $result->getTicket()],
        ];
    }

    /**
     * Comunicación de baja — anula una factura/boleta ya aceptada
     * por SUNAT (a diferencia de una nota de crédito, que corrige el
     * monto pero no borra el comprobante). Asíncrona igual que el
     * resumen de boletas: devuelve un ticket, se resuelve con
     * /consultar-ticket.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function anular(array $payload): array
    {
        foreach (['credenciales', 'empresa', 'tipoDocumento', 'serie', 'numero', 'motivo'] as $campo) {
            if (!isset($payload[$campo])) {
                return $this->errorValidacion("falta el campo \"$campo\" en el request");
            }
        }

        try {
            // El correlativo de la comunicación de baja en sí — un
            // valor por día alcanza (SUNAT permite reusar), acá se
            // deriva de serie+número de lo que se anula para no
            // necesitar un contador aparte.
            $correlativo = (string) $payload['numero'];
            $voided = VoidedBuilder::construir(
                $payload['empresa'],
                (string) $payload['tipoDocumento'],
                (string) $payload['serie'],
                (string) $payload['numero'],
                (string) $payload['motivo'],
                $correlativo
            );
        } catch (\Throwable $e) {
            return $this->errorValidacion('comunicación de baja mal formada: ' . $e->getMessage());
        }

        try {
            $see = SeeFactory::construir($payload['credenciales']);
        } catch (\Throwable $e) {
            return $this->errorValidacion('credenciales inválidas: ' . $e->getMessage());
        }

        try {
            $result = $see->send($voided);
        } catch (\Throwable $e) {
            return [
                'estado' => 'pendiente',
                'error' => 'no se pudo contactar a SUNAT: ' . $e->getMessage(),
            ];
        }

        if ($result === null || !$result->isSuccess()) {
            $error = $result?->getError();

            return [
                'estado' => 'rechazado',
                'respuesta' => $error === null ? null : ['codigo' => $error->getCode(), 'mensaje' => $error->getMessage()],
                'error' => $error?->getMessage() ?? 'SUNAT rechazó la comunicación de baja sin detalle',
            ];
        }

        return [
            'estado' => 'pendiente',
            'respuesta' => ['ticket' => $result->getTicket()],
        ];
    }

    /**
     * Consulta el estado de un ticket de resumen (boleta) o de
     * anulación. Mismo formato de respuesta que /emitir — quien llama
     * no necesita tratarlo distinto.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function consultarTicket(array $payload): array
    {
        foreach (['credenciales', 'ticket'] as $campo) {
            if (!isset($payload[$campo])) {
                return $this->errorValidacion("falta el campo \"$campo\" en el request");
            }
        }

        try {
            $see = SeeFactory::construir($payload['credenciales']);
        } catch (\Throwable $e) {
            return $this->errorValidacion('credenciales inválidas: ' . $e->getMessage());
        }

        try {
            $status = $see->getStatus((string) $payload['ticket']);
        } catch (\Throwable $e) {
            // Igual que el "98 en proceso" de formatearEstadoTicket: se
            // devuelve el ticket de vuelta en 'respuesta' para que
            // lib/sunat/directo.ts nunca lo pierda entre reintentos —
            // sin esto, un timeout de red acá dejaba la transacción
            // "pendiente" sin ticket guardado, imposible de reconsultar.
            return [
                'estado' => 'pendiente',
                'respuesta' => ['ticket' => (string) $payload['ticket']],
                'error' => 'no se pudo consultar el ticket: ' . $e->getMessage(),
            ];
        }

        return $this->formatearEstadoTicket($status, (string) $payload['ticket']);
    }

    /**
     * Código 98 = SUNAT todavía lo está procesando — ni aceptado ni
     * rechazado, hay que volver a consultar más tarde (StatusResult,
     * ver vendor/greenter/core .../Model/Response/StatusResult.php).
     * Se devuelve el mismo ticket en "pendiente" para que quien llama
     * no tenga que acordarse de guardarlo aparte entre consultas.
     */
    private function formatearEstadoTicket(StatusResult $status, string $ticket): array
    {
        if ($status->getCode() === '98') {
            return ['estado' => 'pendiente', 'respuesta' => ['ticket' => $ticket]];
        }

        $cdr = $status->getCdrResponse();

        return [
            'estado' => $cdr !== null && $cdr->isAccepted() ? 'aceptado' : 'rechazado',
            'respuesta' => $cdr === null ? null : [
                'codigo' => $cdr->getCode(),
                'descripcion' => $cdr->getDescription(),
                'notas' => $cdr->getNotes(),
            ],
            'hash' => $cdr?->getId(),
            'cdrBase64' => $status->getCdrZip() === null ? null : base64_encode($status->getCdrZip()),
        ];
    }

    private function errorValidacion(string $mensaje): array
    {
        return ['estado' => 'rechazado', 'error' => $mensaje];
    }
}
