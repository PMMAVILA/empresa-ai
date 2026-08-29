<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Client\Client;
use Greenter\Model\Company\Address;
use Greenter\Model\Company\Company;
use Greenter\Model\Sale\FormaPagos\FormaPagoContado;
use Greenter\Model\Sale\Invoice;
use Greenter\Model\Sale\Legend;
use Greenter\Model\Sale\SaleDetail;

/**
 * Arma un Invoice de Greenter (factura/boleta, UBL 2.1 vía tipoDoc
 * 01/03) a partir del JSON que manda lib/sunat/directo.ts — mismos
 * nombres de campo que Comprobante en lib/sunat/provider.ts, más los
 * datos de la empresa emisora (organizations.ruc/razon_social/etc.).
 *
 * Nota de alcance (Día 2): solo factura/boleta al contado, sin
 * descuentos/cargos/percepción/detracción/guía embebida — se agrega
 * cuando un caso real lo pida, no antes.
 */
final class InvoiceBuilder
{
    /** @param array<string, mixed> $empresa */
    /** @param array<string, mixed> $comprobante */
    public static function construir(array $empresa, array $comprobante): Invoice
    {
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
            ->setRznSocial((string) $comprobante['clienteDenominacion'])
            ->setEmail($comprobante['clienteEmail'] ?? null);

        if (!empty($comprobante['clienteDireccion'])) {
            $client->setAddress((new Address())->setDireccion((string) $comprobante['clienteDireccion']));
        }

        $details = array_map(
            static fn (array $item) => self::construirDetalle($item),
            $comprobante['items']
        );

        $tipoDoc = $comprobante['tipo'] === 'boleta' ? '03' : '01';

        $invoice = (new Invoice())
            ->setUblVersion('2.1')
            ->setTipoOperacion((string) $comprobante['tipoOperacion'])
            ->setTipoDoc($tipoDoc)
            ->setSerie((string) $comprobante['serie'])
            ->setCorrelativo((string) $comprobante['numero'])
            ->setFechaEmision(new \DateTime((string) $comprobante['fechaEmision']))
            ->setFormaPago(new FormaPagoContado())
            ->setTipoMoneda((string) $comprobante['moneda'])
            ->setCompany($company)
            ->setClient($client)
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
                (new Legend())->setCode('1000')->setValue(self::montoEnLetras((float) $comprobante['total'])),
            ]);

        return $invoice;
    }

    public static function construirDetalle(array $item): SaleDetail
    {
        return (new SaleDetail())
            ->setCodProducto($item['codigo'] ?? null)
            ->setUnidad((string) $item['unidadMedidaSunat'])
            ->setDescripcion((string) $item['descripcion'])
            ->setCantidad((float) $item['cantidad'])
            ->setMtoValorUnitario((float) $item['valorUnitario'])
            ->setMtoPrecioUnitario((float) $item['precioUnitario'])
            ->setMtoValorVenta((float) $item['subtotal'])
            ->setMtoBaseIgv((float) $item['subtotal'])
            ->setPorcentajeIgv(self::porcentajeIgv((string) $item['tipoAfectacionIgv']))
            ->setIgv((float) $item['igv'])
            ->setTipAfeIgv((string) $item['tipoAfectacionIgv'])
            ->setTotalImpuestos((float) $item['igv']);
    }

    /**
     * 18% solo para gravado (Catálogo 07: códigos "10"-"19") — un
     * ítem exonerado/inafecto (20-39) tiene igv=0 pero antes seguía
     * mandando 18.00 acá, una inconsistencia que SUNAT puede rechazar
     * (o peor, aceptar con un XML que no refleja la realidad).
     */
    private static function porcentajeIgv(string $tipoAfectacionIgv): float
    {
        return str_starts_with($tipoAfectacionIgv, '1') ? 18.00 : 0.00;
    }

    /**
     * Leyenda "SON: ... CON 00/100 SOLES" — SUNAT la exige (Cat.
     * leyenda 1000) pero no valida el texto en sí, así que un
     * redondeo simple alcanza para el Día 2. Reemplazar por un
     * conversor número→letras real antes de producción.
     */
    public static function montoEnLetras(float $total): string
    {
        $entero = (int) floor($total);
        $centimos = (int) round(($total - $entero) * 100);

        return sprintf('SON %d CON %02d/100 SOLES', $entero, $centimos);
    }
}
