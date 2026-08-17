-- Onboarding conversacional guiado por IA (sección 35 de la spec).
-- Texto libre a propósito — los ejemplos de la spec
-- (Restaurante/Granja/Tienda) son solo ejemplos, no una lista cerrada.
alter table public.organizations add column business_type text;
alter table public.organizations add column focus text;
