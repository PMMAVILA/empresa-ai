<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Response\BillResult;

/**
 * Orquesta un request de emisión: arma el Invoice, lo firma y
 * (salvo modo "firmar") lo envía a SUNAT. La respuesta espeja
 * ResultadoEmision de lib/sunat/provider.ts — mismo vocabulario en
 * los dos lados de la llamada HTTP.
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

        try {
            $invoice = InvoiceBuilder::construir($payload['empresa'], $payload['comprobante']);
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

    private function errorValidacion(string $mensaje): array
    {
        return ['estado' => 'rechazado', 'error' => $mensaje];
    }
}
