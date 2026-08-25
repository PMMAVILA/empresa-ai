<?php

declare(strict_types=1);

namespace EmpresaAi\Greenter;

/**
 * Greenter firma con un string PEM que trae el certificado y la clave
 * privada concatenados (ver SignedXml::setCertificate en
 * vendor/greenter/xmldsig — usa el mismo string como ambos). Los
 * certificados que entrega SUNAT/las entidades certificadoras vienen
 * en .pfx (PKCS#12), así que este paso convierte con openssl_pkcs12_read
 * (built-in de PHP, sin invocar el binario openssl por shell).
 */
final class CertificateConverter
{
    /**
     * @throws \RuntimeException si el .pfx o la contraseña son inválidos
     */
    public static function pfxABasePem(string $pfxBinario, string $clave): string
    {
        $certs = [];
        if (!openssl_pkcs12_read($pfxBinario, $certs, $clave)) {
            throw new \RuntimeException(
                'No se pudo leer el certificado .pfx — contraseña incorrecta o archivo corrupto.'
            );
        }

        if (empty($certs['cert']) || empty($certs['pkey'])) {
            throw new \RuntimeException('El .pfx no contiene certificado y clave privada válidos.');
        }

        return $certs['cert'] . $certs['pkey'];
    }
}
