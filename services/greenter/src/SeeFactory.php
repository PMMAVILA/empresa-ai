<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

use Greenter\See;
use Greenter\Ws\Services\SunatEndpoints;

final class SeeFactory
{
    /** @param array<string, mixed> $credenciales */
    public static function construir(array $credenciales): See
    {
        $see = new See();
        $see->setService(
            $credenciales['ambiente'] === 'produccion'
                ? SunatEndpoints::FE_PRODUCCION
                : SunatEndpoints::FE_BETA
        );
        $see->setClaveSOL(
            (string) $credenciales['ruc'],
            (string) $credenciales['solUsuario'],
            (string) $credenciales['solClave']
        );

        $certificadoPem = CertificateConverter::pfxABasePem(
            base64_decode((string) $credenciales['certificadoPfxBase64'], true) ?: '',
            (string) $credenciales['certificadoClave']
        );
        $see->setCertificate($certificadoPem);

        return $see;
    }
}
