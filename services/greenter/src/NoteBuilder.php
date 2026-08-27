<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Client\Client;
use Greenter\Model\Company\Address;
use Greenter\Model\Company\Company;
use Greenter\Model\Sale\FormaPagos\FormaPagoContado;
use Greenter\Model\Sale\Legend;
use Greenter\Model\Sale\Note;

/**
 * Arma una nota de crédito/débito de Greenter — un `Note` referenciado
 * a la factura/boleta original (`documentoQueModifica*` en
 * Comprobante, lib/sunat/provider.ts). Va por `sendBill` síncrono
 * igual que una factura (no es el flujo asíncrono de boletas) — reusa
 * `InvoiceBuilder::construirDetalle`/`montoEnLetras`, mismos ítems.
 */
final class NoteBuilder
{
    /** @param array<string, mixed> $empresa */
    /** @param array<string, mixed> $comprobante */
    public static function construir(array $empresa, array $comprobante): Note
    {
        if (!in_array($comprobante['tipo'], ['nota_credito', 'nota_debito'], true)) {
            throw new \InvalidArgumentException('NoteBuilder es solo para nota_credito/nota_debito.');
        }
        foreach (['documentoQueModificaTipo', 'documentoQueModificaSerie', 'documentoQueModificaNumero', 'motivo'] as $campo) {
            if (empty($comprobante[$campo]) && $comprobante[$campo] !== 0) {
                throw new \InvalidArgumentException("falta \"$campo\" — una nota siempre referencia un comprobante original.");
            }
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

        $client = (new Client())
            ->setTipoDoc((string) $comprobante['clienteTipoDocumentoSunat'])
            ->setNumDoc((string) $comprobante['clienteNumeroDocumento'])
            ->setRznSocial((string) $comprobante['clienteDenominacion']);

        $details = array_map(
            static fn (array $item) => InvoiceBuilder::construirDetalle($item),
            $comprobante['items']
        );

        $tipoDocAfectado = $comprobante['documentoQueModificaTipo'] === 'boleta' ? '03' : '01';
        $numDocAfectado = sprintf(
            '%s-%s',
            $comprobante['documentoQueModificaSerie'],
            str_pad((string) $comprobante['documentoQueModificaNumero'], 8, '0', STR_PAD_LEFT)
        );

        return (new Note())
            ->setUblVersion('2.1')
            // '07' nota de crédito / '08' nota de débito — Catálogo 01 SUNAT.
            ->setTipoDoc($comprobante['tipo'] === 'nota_credito' ? '07' : '08')
            ->setSerie((string) $comprobante['serie'])
            ->setCorrelativo((string) $comprobante['numero'])
            ->setFechaEmision(new \DateTime((string) $comprobante['fechaEmision']))
            ->setFormaPago(new FormaPagoContado())
            ->setTipoMoneda((string) $comprobante['moneda'])
            ->setCompany($company)
            ->setClient($client)
            ->setTipDocAfectado($tipoDocAfectado)
            ->setNumDocfectado($numDocAfectado)
            // Catálogo 09 (NC) / 10 (ND) — se valida en catalogos.ts
            // antes de que el payload llegue acá.
            ->setCodMotivo((string) $comprobante['motivo'])
            ->setDesMotivo((string) ($comprobante['motivoDescripcion'] ?? self::descripcionPorDefecto((string) $comprobante['motivo'])))
            ->setMtoOperGravadas((float) ($comprobante['totalGravada'] ?? 0))
            ->setMtoOperExoneradas((float) ($comprobante['totalExonerada'] ?? 0))
            ->setMtoOperInafectas((float) ($comprobante['totalInafecta'] ?? 0))
            ->setMtoIGV((float) $comprobante['totalIgv'])
            ->setValorVenta((float) ($comprobante['totalGravada'] ?? 0))
            ->setSubTotal((float) $comprobante['total'])
            ->setMtoImpVenta((float) $comprobante['total'])
            ->setTotalImpuestos((float) $comprobante['totalIgv'])
            ->setDetails($details)
            ->setLegends([
                (new Legend())->setCode('1000')->setValue(InvoiceBuilder::montoEnLetras((float) $comprobante['total'])),
            ]);
    }

    private static function descripcionPorDefecto(string $codigoMotivo): string
    {
        // Solo los motivos más comunes (Catálogo 09/10 SUNAT) — se
        // amplía cuando un caso real pida uno que no está acá, no antes.
        $motivos = [
            '01' => 'Anulación de la operación',
            '02' => 'Anulación por error en el RUC',
            '03' => 'Corrección por error en la descripción',
            '04' => 'Descuento global',
            '05' => 'Descuento por ítem',
            '06' => 'Devolución total',
            '07' => 'Devolución por ítem',
            '10' => 'Otros conceptos',
        ];

        return $motivos[$codigoMotivo] ?? "Motivo $codigoMotivo";
    }
}
