Estructura inicial

mkdir iptvv
cd iptvv

Archivos iniciales
iptvv/
├── CLAUDE.md
├── README.md
├── index.html
├── app.js
├── styles.css
└── samples/

Objetivo REAL del proyecto

NO crear:

Netflix,
IPTV Smarters,
VLC.

SÍ crear:

un reproductor IPTV mínimo,
extremadamente simple,
incremental,
entendible,
depurable.



Cómo correrlo
python3 -m http.server 8080
Abrir:
http://localhost:8080

Lo MÁS importante
El verdadero valor aquí es este enfoque:
primero reproducir UN streamdespués entender bufferingdespués métricasdespués playlistsdespués calidaddespués arquitectura
NO al revés.
