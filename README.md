# IPTVV

Proyecto experimental para aprender IPTV y streaming paso a paso.

## Objetivo inicial

La meta NO es construir una plataforma completa.

La primera meta es simplemente:

1. Pegar una URL IPTV HLS (.m3u8)
2. Reproducir video
3. Ver errores
4. Entender el flujo básico

## Filosofía

- Código simple
- Sin sobreingeniería
- Sin frameworks complejos inicialmente
- Todo incremental
- Cada paso debe funcionar antes de avanzar

## Fases

### Fase 1
Reproducir un stream HLS básico.

### Fase 2
Agregar métricas:
- bitrate
- buffering
- errores
- tiempo de carga

### Fase 3
Soporte playlist M3U.

### Fase 4
Canales y navegación.

### Fase 5
Buffer inteligente y reconexión.

## Tecnologías iniciales

- HTML
- CSS
- JavaScript vanilla
- hls.js

## Cómo correrlo (desarrollo en browser)

```
cd /Applications/MAMP/htdocs/iptvv
python3 -m http.server 5500 --directory www
```

Luego abrir `http://localhost:5500` en el navegador. Los archivos
web viven en `www/`; el resto (`update-channels.js`, configs) queda
en la raíz.

Si aparece `Address already in use`, otro proceso usa ese puerto. En esta
Mac los puertos 8080-8082 y 9000 están tomados por nginx/php-fpm de
Homebrew. Usar 5500, 9090 o 3000.

## Actualizar la lista de canales

`channels.json` se genera con un script Node que:

1. Baja playlists M3U públicas (Free-TV/IPTV, iptv-org categorías).
2. Para cada URL hace fetch y verifica `200 + Access-Control-Allow-Origin
   + content-type m3u8` (que es lo que el browser exige para reproducir).
3. Categoriza por `group-title` o por keyword en el nombre.
4. Escribe `channels.json` ordenado.

Para correrlo:

```
node update-channels.js
```

Tarda 2-5 minutos (verifica ~1000 URLs con concurrencia 30). Al final
imprime cuántos pasaron y un breakdown por categoría. La app sólo lee
`channels.json`, así que no hace falta recargar nada del lado del
server — basta `Cmd+Shift+R` en el browser.

Para sumar más fuentes, editar el array `SOURCES` arriba del script. Para
sumar canales fijos curados a mano, editar `SEEDS`.

## Regla importante

NO agregar:
- backend
- bases de datos
- autenticación
- Electron
- React
- transcoding
- ABR complejo

hasta que la reproducción básica funcione correctamente.




