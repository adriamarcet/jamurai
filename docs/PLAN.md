# Jamurai: plan de la reescritura

Fuente de verdad de las funcionalidades: [`design-features.md`](design-features.md). `CLAUDE.md` describe la app actual y se irá sustituyendo fase a fase.

## 1. Plan técnico

### Stack

| Pieza | Elección | Por qué |
|---|---|---|
| UI | React 19 + TypeScript strict + Vite (última estable) | Base actual, actualizada. antd 6 pide React ≥ 18. |
| Componentes | antd 6 con `ConfigProvider` (tokens propios, algoritmo claro/oscuro) | Decidido en el design doc. Se elimina Tailwind. |
| i18n | `react-i18next` + `i18next-browser-languagedetector` | ES/EN, por defecto idioma del navegador (inglés si no es español). Locale de antd y de `dayjs` enlazados. |
| Estado | `zustand` + historial propio (snapshots con estructura compartida) | Store pequeño, fácil de testear fuera de React; deshacer/rehacer = pila de estados de edición. |
| Demux + decodificación | `mediabunny` (MPL-2.0) sobre WebCodecs `AudioDecoder` | Lee MP4/M4A, MP3, WAV, OGG por trozos con `File.slice`, sin cargar el archivo entero. |
| Fallback de códec | `@ffmpeg/ffmpeg` (single-thread), cargado solo si hace falta | Para navegadores sin el códec en WebCodecs. Single-thread evita exigir COOP/COEP. |
| MP3 | encoder LAME en wasm (p. ej. `@mediabunny/mp3-encoder`) | Mantenido, rápido, en worker. LAME es LGPL: ver dudas. |
| ZIP | `client-zip` (MIT) | ZIP en streaming con ZIP64 (archivos > 4 GB). |
| PWA | `vite-plugin-pwa` (Workbox) | Precache de recursos propios, `registerType: 'prompt'` para el aviso de versión nueva, nunca cachea audio. |
| Fuentes | `@fontsource-variable/archivo` | Servida desde la app, con eje de anchura. |
| Tests | Vitest + Playwright (Chromium + Firefox) + GitHub Actions | Como pide el design doc. |

### Workers

```
main (React, store, Web Audio)
 ├─ analysis.worker   lee el archivo por bloques → PCM → envolvente RMS (50 ms, máx. entre canales)
 │                    + pirámide de picos min/max para la onda. Progreso real y cancelación.
 ├─ decode.worker     decodifica un rango [t0, t1] bajo demanda (reproducir, lupa, exportar)
 └─ export.worker     por pista: rango PCM → fundidos → loudness (2 pasadas) → WAV/MP3
                      → client-zip → destino (archivo elegido u OPFS)
```

Claves para que 2 h no revienten la memoria:

- **Nunca guardo el PCM del ensayo.** El análisis lo recorre una vez y se queda solo con la envolvente RMS (2 h × 20 ventanas/s ≈ 144 000 valores) y los picos (unos pocos MB).
- **La detección de silencio corre sobre la envolvente**, así que cambiar umbral o duración mínima re-corta al instante sin volver a decodificar.
- Reproducir o ampliar con la lupa decodifica solo el tramo necesario (WAV: lectura directa por offset; comprimidos: seek con mediabunny).
- Exportar va pista a pista; como mucho hay una pista decodificada en memoria a la vez.

### Decodificación por navegador

| Formato | Chrome | Firefox |
|---|---|---|
| WAV 16/24/32f, RF64, BWF | Lector propio por bloques (no usa WebCodecs) | Igual |
| MP3 | mediabunny + WebCodecs | mediabunny + WebCodecs |
| M4A/AAC | mediabunny + WebCodecs | WebCodecs si el sistema tiene AAC; si no, ffmpeg.wasm |

Al elegir archivo pruebo `AudioDecoder.isConfigSupported()` con la config real del archivo y elijo la vía. ffmpeg.wasm (≈ 30 MB) solo se descarga si hace falta, y se cachea para uso sin conexión.

### Guardado (ZIP en streaming)

- **Chrome/Edge:** `showSaveFilePicker` → el ZIP se escribe directamente en el archivo elegido mientras se genera. "Guardar en carpeta" con `showDirectoryPicker`.
- **Firefox:** no tiene selector de archivo ni de carpeta. El ZIP se escribe en streaming a **OPFS** (disco, no RAM) y al terminar se descarga ese archivo con un enlace normal. Límite real: hace falta espacio libre temporal igual al tamaño del ZIP, y la cuota de almacenamiento del navegador. Al terminar se borra de OPFS. Ver dudas.

### Modelo de datos de la sesión

```ts
Session {
  id; createdAt; updatedAt
  source: { name, size, lastModified, durationSec, sampleRate, channels, bitDepth, codec,
            fingerprint }            // SHA-256 de tamaño + 16 trozos de 64 KB repartidos
  settings: { thresholdDb, minSilenceSec, minTrackSec }
  recordingDate                      // de metadatos o lastModified, editable
  autoCuts: Range[]                  // resultado de la detección, para "Resetear"
  tracks: Track[]                    // orden = orden del ensayo
  history: { past, future }          // solo en memoria; no se persiste
}
Track { id, start, end, origStart, origEnd, name, tag?, favorite, fadeIn, fadeOut,
        removed: null | 'user' | 'short', removedIndex }
```

La numeración se calcula siempre a partir de las pistas visibles (01, 02, 03…), sin huecos. Las fechas y tiempos se guardan en segundos (float) y se convierten a muestras al exportar.

## 2. Plan de diseño (frontend-design)

Concepto: **edición de cinta**. Cortar un ensayo en pistas es lo que se hacía con la cinta magnética: marcar con lápiz graso, cortar en diagonal y empalmar. La onda es la cinta; los cortes son marcas de empalme en diagonal; los handles son marcas de lápiz graso. Todo lo demás, sobrio.

![Boceto claro y oscuro](design/plan-visual.png)

### Paleta

| Nombre | Claro | Oscuro | Uso |
|---|---|---|---|
| Leader | `#F4F5F2` | — | Fondo claro (gris frío, no crema) |
| Graphite | `#1F2126` | `#1F2126` fondo | Texto en claro / fondo en oscuro |
| Oxide | `#6B3F2A` | `#D8B79C` | La onda (color de cinta magnética) |
| Splice blue | `#2B4FC4` | `#7D98F2` | `colorPrimary` de antd: acciones, foco, pista activa |
| Grease pencil | `#F0B429` | `#F0B429` | Cortes y handles (con contorno Graphite para contraste AA) |
| Cue red | `#D43D2A` | `#F0604D` | Cabezal de reproducción y acciones destructivas |

### Tipografía

Una sola familia, **Archivo** variable (pesos y anchuras), servida desde la app.

- Logo "Jamurai": anchura 125 %, peso ~820. El eslogan en peso normal al lado.
- Números de pista: anchura 75 %, peso 700, cifras tabulares. Son una secuencia real (orden del ensayo).
- Texto e interfaz: anchura 100 %, 14–16 px. Tiempos con cifras tabulares, sin monoespaciada.

### Layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ Jamurai  Cut long audio files into tracks        Idioma  Tema  Ko-fi │
├──────────────────────────────────────────────────────────────────────┤
│ ensayo.12.dic   1 h 48 min, 6 pistas, 9 dic 2026   ↶ ↷  Guardar pistas│
│ ┌──────────────────────────────────────────────────────────────────┐ │  ← onda general (fija al hacer scroll)
│ │▌▌▌▌▌/▌▌▌▌▌▌▌ /▌▌[▌▌▌▌]▌/▌▌▌▌▌▌▌/▌▌▌▌▌/▌▌▌▌▌                        │ │    cortes en diagonal, pista activa resaltada
│ │ 01     02      03      04     05    06                            │ │
│ └──────────────────────────────────────────────────────────────────┘ │
│ Filtro: [tag ▾] [★ solo destacadas]   Ajustes de corte ▸              │
│ ┌──┬────────────┬──────────────────────────────────┬──────────────┐ │
│ │02│ Canción 1  │ ░░▐▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▌▐░░ │ 04:12        │ │  ← handles de lápiz graso; audio vecino atenuado
│ │  │ [tag] ☆    │                                  │ al guardar   │ │
│ └──┴────────────┴──────────────────────────────────┴──────────────┘ │
│                     ( Unir con la siguiente )                         │
│ ...                                                                   │
│ ▸ Pistas eliminadas (2)                                               │
└──────────────────────────────────────────────────────────────────────┘
```

Estado vacío: la zona de subida (`Upload.Dragger`) ocupa el sitio de la onda general, con una cinta plana dibujada y el texto "Suelta aquí la grabación del ensayo". Los ajustes de corte (umbral, silencio mínimo, pista mínima) van debajo, antes de "Analizar".

Por debajo de 720 px: la fila de pista se apila (número y nombre arriba, onda a todo el ancho, tiempo y acciones abajo). Todo alineado a la izquierda.

### Principios

1. La onda es el único elemento con carácter. El resto usa antd con radios pequeños (4–6 px), sin sombras ni degradados.
2. El color significa algo: amarillo = corte, azul = acción o selección, rojo = reproducción o borrar. Nada decorativo.
3. Movimiento solo como respuesta (abrir eliminadas, confirmar un corte). Con `prefers-reduced-motion`, nada.
4. Textos cortos en voz activa. El botón y el aviso usan el mismo verbo: "Guardar pistas" → "Pistas guardadas".

### Revisión contra el brief

- Primera idea: fondo casi negro con un acento verde para la onda (como la app actual). Es el cliché nº 2 de las apps de audio. Cambiado por la metáfora de cinta (marrón óxido + lápiz graso), que viene del oficio de editar grabaciones.
- Descartado usar monoespaciada para los tiempos: cifras tabulares de Archivo hacen el mismo trabajo sin el aire de "dashboard".
- Descartados los separadores "·" en los metadatos y las etiquetas en mayúsculas.

## 3. Fases

0. Base: Vite, TS, React 19, antd 6 + tema, i18n, fuentes, Vitest, Playwright, CI, layout vacío, CLAUDE.md al día.
1. Motor de audio.
2. Revisión y edición.
3. Exportación.
4. Persistencia.
5. PWA y acabado.
