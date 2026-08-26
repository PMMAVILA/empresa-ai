<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Company\Address;
use Greenter\Model\Company\Company;
use Greenter\Model\Summary\Summary;
use Greenter\Model\Summary\SummaryDetail;

/**
 * Arma un "resumen diario" (RC) de boletas — el flujo asíncrono que
 * SUNAT exige para boletas en vez del `sendBill` síncrono de
 * facturas: se manda un ticket, y recién con `getStatus($ticket)` se
 * sabe si SUNAT las aceptó (ver EmisionController::resumen/consultarTicket).
 *
 * Alcance actual (Día 4): un resumen con una sola boleta — mismo
 * comprobante que llega a /emitir, solo que enrutado distinto según
 * tipo. Agrupar varias boletas en un mismo resumen (lo normal en
 * producción, uno por día) es una optimización de volumen que se
 * agrega cuando el caso real lo pida.
 */
final class SummaryBuilder
{
    /** @param array<string, mixed> $empresa */
    /** @param array<string, mixed> $comprobante */
    public static function construir(array $empresa, array $comprobante, string $correlativo): Summary
    {
        if ($comprobante['tipo'] !== 'boleta') {
            throw new \InvalidArgumentException('SummaryBuilder es solo para boletas — facturas van por /emitir.');
        }

        $company = (new Company())
            ->setRuc((string) $empresa['ruc'])
            ->setRazonSocial((string) $empresa['razonSocial'])
            ->setNombreComercial((string) ($empresa['nombreComercial'] ?? $empresa['razonSocial']))
            ->setAddress(
                (new Address())
                    ->setUbigueo((string) ($empresa['ubigueo'] ?? ''))
                    ->setDepartamento((string) ($empresa['departamento'] ?? ''))
                    ->setProvincia((string) ($empresa['provincia'] ?? ''))
                    ->setDistrito((string) ($empresa['distrito'] ?? ''))
                    ->setDireccion((string) ($empresa['direccion'] ?? ''))
            );

        $serieNro = sprintf(
            '%s-%s',
            $comprobante['serie'],
            str_pad((string) $comprobante['numero'], 8, '0', STR_PAD_LEFT)
        );

        $detalle = (new SummaryDetail())
            ->setTipoDoc('03')
            ->setSerieNro($serieNro)
            ->setClienteTipo((string) $comprobante['clienteTipoDocumentoSunat'])
            ->setClienteNro((string) $comprobante['clienteNumeroDocumento'])
            // '1' = agregar (boleta nueva) — Catálogo 17 SUNAT. '2'
            // sería anular una ya reportada, no aplica acá (eso es
            // generar_anulacion, Día 5).
            ->setEstado('1')
            ->setTotal((float) $comprobante['total'])
            ->setMtoOperGravadas((float) ($comprobante['totalGravada'] ?? 0))
            ->setMtoOperInafectas((float) ($comprobante['totalInafecta'] ?? 0))
            ->setMtoOperExoneradas((float) ($comprobante['totalExonerada'] ?? 0))
            ->setMtoIGV((float) $comprobante['totalIgv']);

        return (new Summary())
            ->setCorrelativo($correlativo)
            ->setFecGeneracion(new \DateTime((string) $comprobante['fechaEmision']))
            ->setFecResumen(new \DateTime())
            ->setMoneda((string) $comprobante['moneda'])
            ->setCompany($company)
            ->setDetails([$detalle]);
    }
}
