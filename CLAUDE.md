# IPTVV Rules

## Objetivo del proyecto

Construir un IPTV viewer extremadamente simple e incremental.

## Prioridad absoluta

Primero reproducir video correctamente.

## NO hacer todavía

No crear:
- arquitecturas enterprise
- microservicios
- docker
- backend complejo
- auth
- usuarios
- dashboards
- analytics
- transcoding
- cache distribuido

## Filosofía

Cada etapa debe:
1. funcionar
2. ser pequeña
3. ser entendible
4. poder probarse manualmente

## Stack inicial

- HTML
- CSS
- JavaScript vanilla
- hls.js

## Primera meta técnica

Reproducir una URL .m3u8 usando hls.js.

## Reglas de código

- código simple
- evitar abstracciones innecesarias
- evitar dependencias innecesarias
- comentar partes críticas
- no crear archivos gigantes
- mantener estructura mínima

## Flujo de desarrollo

1. implementar
2. probar
3. confirmar funcionamiento
4. avanzar

Nunca asumir que algo funciona sin prueba real.