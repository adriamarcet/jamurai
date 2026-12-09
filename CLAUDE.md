# Jamurai: funcionalidades (fuente de verdad)

Web app gratuita, sin backend, para músicos: subes la grabación larga de un ensayo y la app la divide en pistas cortando por los silencios. Todo el audio se procesa en el dispositivo; nunca se sube nada.

Este documento describe **lo que hace la app en esta rama**. Lo que falta por construir está en [`docs/design-features.md`](docs/design-features.md) (design doc, fuente de verdad de lo que hay que construir) y el plan en [`docs/PLAN.md`](docs/PLAN.md). Cada PR actualiza este archivo: sustituye el comportamiento antiguo por el nuevo.

> Estado: **reescritura en curso, fase 2 (revisión y edición)**. Analiza el ensayo, y las pistas se escuchan y se editan; todavía no se pueden guardar (fase 3). Las fases se integran en la rama `next`, que pasa a `main` (producción) al terminar la fase 3.

## Stack y ejecución

- React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`) + Vite 8.
  - TypeScript 7 todavía no es compatible con `typescript-eslint`; se sube cuando lo sea.
- Ant Design 6 como sistema de componentes, personalizado vía `ConfigProvider` (`src/app/theme.ts`). Sin Tailwind.
- i18n con `react-i18next`: español e inglés. Textos en `src/i18n/locales/{es,en}.json`; ningún texto de interfaz va en el código.
- Estado con `zustand`: preferencias (`jamurai.preferences`), ajustes de corte (`jamurai.cut-settings`) y repertorio de tags (`jamurai.repertoire`) persistidos en `localStorage`. La edición de pistas vive en memoria (se persiste en la fase 4).
- Audio: lector WAV propio por bloques y `mediabunny` (MPL-2.0) para demultiplexar y decodificar MP3/M4A/AAC por trozos con WebCodecs, todo dentro de un Web Worker.
- Fuente Archivo variable servida desde la app (`@fontsource-variable/archivo`), sin Google Fonts.
- Node 24 LTS (`.nvmrc`). `npm run dev` (puerto 5173), `npm run build` → `dist/`.
- Deploy en Netlify (`netlify.toml`): Node 24, redirect SPA, cabeceras de seguridad y CSP sin hosts de terceros (`'wasm-unsafe-eval'` y `worker-src blob:` preparados para los workers y el codificador MP3).

## Tests y CI

- `npm test`: Vitest (jsdom) para unitarios y componentes (`src/**/*.test.ts(x)`).
- `npm run e2e`: Playwright en Chromium y Firefox (`e2e/`), contra el build de producción.
- `npm run lint`, `npm run typecheck`.
- GitHub Actions (`.github/workflows/ci.yml`) en cada PR y push a `main`: lint, tipos, unitarios, build y e2e en los dos navegadores.

## Mapa de archivos

| Archivo | Qué contiene |
|---|---|
| `src/main.tsx` | Arranque: fuente, i18n, estilos globales, providers |
| `src/App.tsx` | Layout: cabecera, contenido, pie |
| `src/app/theme.ts` | Paleta "edición de cinta" y tema de antd para claro/oscuro |
| `src/app/AppProviders.tsx` | `ConfigProvider` con tema y locale de antd; sincroniza `lang`, `data-theme` y título del documento |
| `src/app/AppHeader.tsx` | Logo, eslogan, selector de idioma, selector de tema, Ko-fi |
| `src/app/useJamuraiColors.ts` | Colores del tema para los componentes canvas propios |
| `src/features/source/SourcePicker.tsx` | Zona para soltar o elegir el audio |
| `src/lib/fileName.ts` | `stripExtension` y tipos de archivo aceptados |
| `src/lib/time.ts` | Formato de tiempos (`3:05`, `1:02:03`) |
| `src/audio/wav.ts` | Cabecera WAV/BWF/RF64 y conversión de bloques a float |
| `src/audio/wavWriter.ts` | Escritura de WAV 8/16/24/32 bit y float |
| `src/audio/envelope.ts` | `EnvelopeBuilder`: RMS por ventana de 50 ms y picos para la onda |
| `src/audio/silence.ts` | Ajustes por defecto y límites, validación, detección de silencios y de pistas |
| `src/audio/analyzeFile.ts` | Análisis completo de un archivo (WAV o comprimido) por bloques |
| `src/audio/analysis.worker.ts`, `analysisClient.ts` | Worker de análisis, progreso con tiempo restante y cancelación |
| `src/state/session.ts` | Archivo elegido, ajustes de corte y estado del análisis |
| `src/state/tracks.ts` | Modelo de pista y operaciones puras: recortar, partir, unir, quitar, restaurar, renombrar, tag, favorita, fundidos, numeración, deshacer/rehacer |
| `src/state/editor.ts` | Store de la edición con historial, pista activa y filtros |
| `src/state/playback.ts` | Reproducción: una pista a la vez, posición, saltos |
| `src/state/repertoire.ts` | Tags recordados entre ensayos |
| `src/audio/rangeReader.ts`, `decode.worker.ts`, `decodeClient.ts` | Decodificación de un tramo concreto bajo demanda, en un worker |
| `src/audio/player.ts` | Reproductor propio: Web Audio por trozos de 4 s, con fundidos |
| `src/features/editor/` | Onda general, lista de pistas, onda con handles y lupa, eliminadas, atajos y sincronización con el análisis |
| `src/features/analysis/` | Panel de ajustes de corte y panel de análisis/resultado |
| `src/i18n/` | Configuración de idiomas y traducciones |
| `src/state/preferences.ts` | Preferencia de tema |

## 1. Cabecera y pie

1. Logo de texto **"Jamurai"** (Archivo, anchura 125 %) con el eslogan **"Cut long audio files into tracks"**, que no se traduce.
2. Selector de idioma (Español / English).
3. Selector de tema: Sistema (por defecto, sigue `prefers-color-scheme`), Claro u Oscuro. Se recuerda entre visitas.
4. Enlace **"Apoya en Ko-fi"** (https://ko-fi.com/jamurai, pestaña nueva) siempre visible en cabecera y pie. No hay otros medios de donación.
5. Pie: "Tu audio no sale de este dispositivo.", Ko-fi y "Informa de un problema" (GitHub Issues del repo).

## 2. Idioma

1. Primera visita: español si el navegador está en cualquier variante de español; si no, inglés.
2. La elección manual se guarda en `localStorage` (`jamurai.language`) y gana a la del navegador.
3. El locale de antd y de `dayjs`, el atributo `lang` del documento y el título de la pestaña siguen al idioma.

## 3. Elegir audio

1. Estado vacío: zona de arrastrar y soltar con una cinta plana dibujada, "Suelta aquí la grabación del ensayo" y el botón "Elegir archivo".
2. Acepta WAV/BWF/RF64, MP3, M4A/MP4 y AAC (`accept`), sin subir nada.
3. Con archivo elegido se muestra su nombre **sin la extensión** (solo se quita la última: `ensayo.12.dic.mp3` → `ensayo.12.dic`), su tamaño y "Cambiar archivo".
4. Elegir archivo no analiza nada: aparecen los ajustes de corte y el botón "Analizar ensayo". Cambiar de archivo cancela un análisis en curso.

## 4. Ajustes de corte

1. **Umbral de silencio**: −60 a −20 dB, paso 1, por defecto **−20 dB**.
2. **Silencio mínimo**: 1 a 10 s, paso 0,5, por defecto **1 s**.
3. **Duración mínima de pista**: 0 a 60 s, paso 1, por defecto **10 s**.
4. Cada ajuste tiene slider y campo numérico con texto de ayuda. Lo escrito a mano se valida: vacío o no numérico mantiene el valor anterior (nunca `NaN`), fuera de rango se ajusta al límite, y se acepta coma decimal.
5. "Volver a los valores por defecto". Los ajustes se recuerdan entre visitas.
6. Tras analizar, cambiar un ajuste recalcula las pistas al momento, sin volver a leer el archivo.

## 5. Análisis

1. Se ejecuta en un Web Worker; la interfaz no se bloquea.
2. **WAV** (PCM 8/16/24/32 bit, float 32/64, `WAVE_FORMAT_EXTENSIBLE`, BWF y RF64): se lee en bloques de 4 MB. Se saltan los chunks desconocidos; si el tamaño de `data` es 0 o mayor que el archivo (grabadora cortada), se usa lo que hay. La fecha de grabación sale del chunk `bext` si existe.
3. **MP3, M4A/AAC y otros comprimidos**: `mediabunny` lee el archivo por trozos y decodifica con WebCodecs. Si el navegador no tiene el códec, error "Este navegador no puede leer este tipo de audio" (todavía sin ffmpeg.wasm de reserva).
4. Nunca se guarda el audio decodificado: solo la envolvente (RMS del canal más fuerte por ventana de 50 ms, en dBFS) y los picos min/max cada 10 ms para la onda. Memoria proporcional a la duración (≈ 6 MB por hora).
5. Barra de progreso real (% leído) con "Quedan unos m:ss" (a partir del 2 % y 1 s) y botón **"Cancelar análisis"**, que termina el worker y libera su memoria → "Análisis cancelado.".
6. El resultado y los errores se quedan visibles hasta el siguiente análisis. Errores con qué ha pasado y cómo arreglarlo: no es audio, códec no soportado, WAV en formato no soportado, archivo sin audio, no se pudo leer, error desconocido.

## 6. Detección de pistas

1. Una ventana es silencio si **todos** los canales están por debajo del umbral (RMS del canal más fuerte < umbral). Un pico aislado no rompe un silencio.
2. Un silencio es una racha de ventanas silenciosas de al menos el silencio mínimo. También cuentan los del principio y el final.
3. Cada pista va del final de un silencio al inicio del siguiente, más **0,5 s** de margen a cada lado tomados del silencio (nunca más de la mitad de un silencio entre dos pistas, para que no se solapen).
4. Las pistas más cortas que la duración mínima no se descartan: se marcan como cortas y se ocultan en "N fragmentos de menos de X s ocultos" (plegado), con su inicio, final y duración reales.
5. Resultado: "Análisis terminado: N pistas" y el editor (sección 7). Si no hay ninguna pista: aviso para bajar el umbral.
6. Tras el análisis, los ajustes de corte se pliegan en un panel "Ajustes de corte". Si cambias un ajuste **sin haber editado nada**, las pistas se recalculan al momento. **Con ediciones**, no se tocan: aparece "Has cambiado los ajustes de corte" con "Volver a cortar" (pide confirmación y descarta ediciones e historial).

## 7. Revisión y edición

1. **Onda general** del ensayo completo, fija arriba al hacer scroll: cortes como diagonales amarillas, número de cada pista debajo, pista activa resaltada en azul y cabezal rojo. Clic → activa la pista de ese punto (o la más cercana), pone el cabezal ahí y la lleva a la vista (si suena, sigue sonando desde ahí).
2. **Fila de cada pista**: número (01, 02… sin huecos, solo pistas no eliminadas), nombre, estrella de favorita, tag (canción), onda propia, botón escuchar/pausar, tiempo y acciones.
   - Nombre: campo que se guarda con Enter **y al salir del campo**; Esc deshace lo escrito. Vacío = nombre por defecto (el tag, o "Pista NN").
   - Tag: uno por pista, con sugerencias del repertorio recordado; se guarda al elegir, con Enter o al salir. Los tags nuevos se recuerdan para próximos ensayos.
   - Tiempo: "duración al guardar" (de handle a handle) o, si es la pista del cabezal, "posición / duración" con "sonando" o "en pausa".
3. **Onda de la pista** con el tramo entre handles en color y el resto atenuado; se ve audio vecino a los lados (≥ 5 s) para poder ampliar. El corte original se marca con una línea discontinua si los handles se han movido. Clic en la onda → cabezal ahí.
4. **Handles** de inicio y final (amarillos, con corte en diagonal): se arrastran con el ratón o el dedo, o con el teclado (foco + ←/→ 0,1 s, Mayús 1 s). Pueden salir del corte original para recuperar audio vecino; mínimo 0,5 s de pista. Mientras se mueven o tienen el foco, una **lupa** flotante muestra ±2 s alrededor del corte con su tiempo exacto ("Corte en 5:05.4").
5. Acciones: **Partir aquí** (en el cabezal, a ≥ 0,5 s de los bordes; la segunda mitad empieza sin nombre ni favorita), **Restablecer recorte** (vuelve al corte original), **Fundido de entrada / salida** (0,5 s, suena al escuchar y se aplicará al guardar), **Quitar**.
6. **Unir con la siguiente** entre cada dos pistas seguidas (oculto mientras hay un filtro): una pista continua con el silencio intermedio. Se deshace con Deshacer o con "Partir aquí".
7. **Pistas eliminadas (N)**, plegado: las quitadas y los fragmentos cortos, con escuchar y **Restaurar** (vuelve a su sitio en orden del ensayo).
8. **Deshacer / Rehacer** (botones y ⌘Z / ⌘⇧Z, Ctrl+Z / Ctrl+Mayús+Z / Ctrl+Y) para todas las ediciones. **Resetear** vuelve a los cortes automáticos (con confirmación; se puede deshacer).
9. **Filtros**: por canción (tag) y "Solo favoritas". Si nada coincide: "Ninguna pista coincide con el filtro" con "Quitar filtro".
10. **Reproducción**: reproductor propio (Web Audio), una sola pista a la vez, siempre de handle a handle. Se decodifica por trozos de 4 s en un worker, nunca la pista entera. No hay URLs `blob:` de audio, así que no hay nada que liberar al quitar pistas o reanalizar.
11. **Atajos** (fuera de campos de texto y handles): Espacio escuchar/pausar, ←/→ ±5 s, ↑/↓ pista anterior/siguiente (si suena, pasa a sonar la nueva; el foco va a su botón de escuchar).

## 8. Aspecto y accesibilidad

1. Paleta: Leader `#F4F5F2`, Graphite `#1F2126`, Oxide `#6B3F2A` / `#D8B79C` (onda), Splice blue `#2B4FC4` / `#7D98F2` (primario), Grease pencil `#F0B429` (cortes y handles), Cue red `#D43D2A` / `#F0604D` (cabezal y borrar).
2. Sin sombras, radios de 4–6 px, cifras tabulares en toda la app.
3. Foco visible con el color primario. Con `prefers-reduced-motion` se anulan animaciones y transiciones.
4. Responsive hasta 360 px: por debajo de 720 px cada pista se apila (número y nombre, onda a todo el ancho, tiempo, acciones).
5. Handles con `role="slider"`, nombre accesible ("Inicio de Ruta 66") y valor en texto; onda general con descripción; botones de escuchar con el nombre de la pista.
