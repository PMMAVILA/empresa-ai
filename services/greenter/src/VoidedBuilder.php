<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\Model\Company\Address;
use Greenter\Model\Company\Company;
use Greenter\Model\Voided\Voided;
use Greenter\Model\Voided\VoidedDetail;

/**
 * Arma una "comunicación de baja" — el trámite para anular una
 * factura ya aceptada por SUNAT (a diferencia de una nota de crédito,
 * que corrige el monto pero no borra el comprobante). SUNAT la exige
 * dentro de un plazo (7 días); expirado ese plazo hay que usar nota
 * de crédito en su lugar. Es asíncrona igual que el resumen de
 * boletas — también devuelve un ticket, no un CDR directo.
 */
final class VoidedBuilder
{
    /** @param array<string, mixed> $empresa */
    public static function construir(array $empresa, string $tipo, string $serie, string $numero, string $motivo, string $correlativo): Voided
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

        $detalle = (new VoidedDetail())
            ->setTipoDoc($tipo === 'boleta' ? '03' : '01')
            ->setSerie($serie)
            ->setCorrelativo(str_pad($numero, 8, '0', STR_PAD_LEFT))
            ->setDesMotivoBaja($motivo);

        return (new Voided())
            ->setCorrelativo($correlativo)
            ->setFecGeneracion(new \DateTime())
            ->setFecComunicacion(new \DateTime())
            ->setCompany($company)
            ->setDetails([$detalle]);
    }
}
