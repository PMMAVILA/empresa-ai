# Microservicio de emisión SUNAT directa (docs/plan-facturacion-sunat.md,
# Día 2). PHP + Greenter, corre aparte del Next.js — Vercel no ejecuta
# PHP nativamente. Pensado para Cloud Run: escucha en $PORT, sin estado.
FROM php:8.3-cli-alpine AS build

RUN apk add --no-cache $PHPIZE_DEPS libzip-dev \
    && docker-php-ext-install soap zip

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app
COPY composer.json composer.lock* ./
RUN composer install --no-dev --no-interaction --optimize-autoloader --no-progress

COPY src ./src
COPY public ./public

FROM php:8.3-cli-alpine

RUN apk add --no-cache libzip \
    && docker-php-ext-install soap zip \
    && adduser -D -H appuser

WORKDIR /app
COPY --from=build /app /app
USER appuser

# Cloud Run inyecta $PORT — el servidor built-in de PHP alcanza para
# este volumen (facturación, no un endpoint de alto tráfico).
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "php -S 0.0.0.0:${PORT} -t public public/index.php"]
