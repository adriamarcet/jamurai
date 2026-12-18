# Jamurai: funcionalidades (fuente de verdad)

Web app gratuita, sin backend, para músicos: subes la grabación larga de un ensayo y la app la divide en pistas cortando por los silencios. Todo el audio se procesa en el dispositivo; nunca se sube nada.

Este documento describe **lo que hace la app en esta rama**. Lo que falta por construir está en [`docs/design-features.md`](docs/design-features.md) (design doc, fuente de verdad de lo que hay que construir) y el plan en [`docs/PLAN.md`](docs/PLAN.md). Cada PR actualiza este archivo: sustituye el comportamiento antiguo por el nuevo.

> Estado: **reescritura completa (fases 0–5)**. Analiza el ensayo, las pistas se escuchan, se editan y se guardan en WAV o MP3, el trabajo se guarda solo en el navegador y la app se instala y funciona sin conexión. Las fases se integran en la rama `next`, que pasa a `main` (producción) al terminar la fase 3.

## Stack y ejecución

- React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`) + Vite 8.
  - TypeScript 7 todavía no es compatible con `typescript-eslint`; se sube cuando lo sea.
- Ant Design 6 como sistema de componentes, personalizado vía `ConfigProvider` (`src/app/theme.ts`). Sin Tailwind.
- i18n con `react-i18next`: español e inglés. Textos en `src/i18n/locales/{es,en}.json`; ningún texto de interfaz va en el código.
- Estado con `zustand`: preferencias (`jamurai.preferences`), ajustes de corte (`jamurai.cut-settings`), repertorio de tags (`jamurai.repertoire`) y opciones de guardado (`jamurai.export`) persistidos en `localStorage`. El trabajo de cada ensayo (sin audio) se guarda en IndexedDB (`src/persist/`).
- Audio: lector WAV propio por bloques y `mediabunny` (MPL-2.0) para demultiplexar y decodificar MP3/M4A/AAC por trozos con WebCodecs, todo dentro de un Web Worker.
- Exportación: `client-zip` (MIT) para el ZIP en streaming y `mediabunny` con `@mediabunny/mp3-encoder` (LAME en WebAssembly, LGPL) para el MP3 cuando el navegador no trae codificador propio. Se carga solo al guardar en MP3.
- Fuente Archivo variable servida desde la app (`@fontsource-variable/archivo`), sin Google Fonts.
- Node 24 LTS (`.nvmrc`). `npm run dev` (puerto 5173), `npm run build` → `dist/`.
- PWA con `vite-plugin-pwa` (Workbox, `generateSW`, `registerType: 'prompt'`): precachea solo los archivos públicos de la app; `sw.js` y el manifiesto con `Cache-Control: no-cache`.
- Deploy en Netlify (`netlify.toml`): Node 24, redirect SPA, cabeceras de seguridad y CSP sin hosts de terceros (`'wasm-unsafe-eval'` y `worker-src blob:` preparados para los workers y el codificador MP3).

## Tests y CI

- `npm test`: Vitest (jsdom) para unitarios y componentes (`src/**/*.test.ts(x)`).
- `npm run e2e`: Playwright en Chromium y Firefox (`e2e/`), contra el build de producción.
- `npm run lint`, `npm run typecheck`, `npm run format` (Prettier: comillas simples, 120 columnas).
- e2e incluye una auditoría WCAG 2.1 AA con axe (`e2e/a11y.spec.ts`, claro y oscuro) y una prueba sin conexión (`e2e/offline.spec.ts`). Los e2e corren con `reducedMotion: 'reduce'`.
- GitHub Actions (`.github/workflows/ci.yml`) en cada PR y push a `main`: lint, tipos, unitarios, build y e2e en los dos navegadores.

## Mapa de archivos

| Archivo | Qué contiene |
|---|---|
| `src/main.tsx` | Arranque: fuente, i18n, estilos globales, providers |
| `src/App.tsx` | Layout: cabecera, contenido, pie |
| `src/app/theme.ts` | Paleta "edición de cinta" y tema de antd para claro/oscuro |
| `src/app/AppProviders.tsx` | `ConfigProvider` con tema y locale de antd; sincroniza `lang`, `data-theme` y título del documento |
| `src/app/AppHeader.tsx` | Logo, eslogan, selector de idioma, selector de tema, Ko-fi |
| `src/app/UpdateNotice.tsx` | Registro del service worker y aviso "Hay una versión nueva" |
| `src/app/useInstall.ts` | Botón "Instalar app" con `beforeinstallprompt` |
| `public/` | Iconos de la app (SVG, 192, 512, maskable, apple-touch) |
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
| `src/state/tracks.ts` | Modelo de pista y operaciones puras: recortar, partir, uniones (cadenas con `next`, enlaces rotos, sin ciclos), quitar, restaurar, renombrar, tag, favorita, fundidos, numeración, deshacer/rehacer |
| `src/state/editor.ts` | Store de la edición con historial, pista activa, filtros y unión en curso |
| `src/state/playback.ts` | Reproducción: una pista a la vez, posición, saltos |
| `src/state/tags.ts` | Tags del ensayo: crear, renombrar (fusiona si ya existe), borrar, contar, color por orden de creación |
| `src/state/repertoire.ts` | Tags recordados entre ensayos |
| `src/audio/rangeReader.ts`, `decode.worker.ts`, `decodeClient.ts` | Decodificación de un tramo concreto bajo demanda, en un worker |
| `src/audio/player.ts` | Reproductor propio: Web Audio por trozos de 4 s, con fundidos |
| `src/features/editor/Tags.tsx` | Fila "Tags" y selector de tag de cada pista |
| `src/features/editor/` | Onda general, lista de pistas, onda con handles y lupa, eliminadas, atajos y sincronización con el análisis |
| `src/features/analysis/` | Panel de ajustes de corte y panel de análisis/resultado |
| `src/export/naming.ts` | Nombres de archivo (numeración, prefijo, tag, texto de favoritas, carpeta principal), carpeta por tag, sufijos de repetidos, árbol de vista previa |
| `src/export/tags.ts` | Datos que se escriben en cada archivo (título, artista, álbum…), sugerencias de género |
| `src/audio/id3.ts` | Etiqueta ID3v2.3 (Latin-1 o UTF-16) |
| `src/audio/riffInfo.ts` | `LIST/INFO` en Windows-1252 y cola del WAV (`LIST/INFO` + chunk `id3 `) |
| `src/export/loudness.ts` | Medidor de loudness BS.1770 (LUFS integrado) y pico; ganancia de normalización |
| `src/export/render.ts` | Pista con ganancia y fundidos; WAV a calidad original y MP3 en streaming |
| `src/export/export.worker.ts`, `exportClient.ts`, `exportProtocol.ts` | Worker de guardado: ZIP o carpeta, progreso, cancelar, destino (archivo elegido, OPFS o memoria) |
| `src/persist/fingerprint.ts` | Huella del audio: SHA-256 del tamaño, el primer y el último MB |
| `src/persist/sessionDoc.ts` | Formato de sesión y `.jamurai` (versión 2; lee la 1), validación al leer |
| `src/persist/db.ts` | IndexedDB `jamurai`: sesiones y análisis por huella, recientes, límite de 20 |
| `src/state/persistence.ts` | Guardado automático, ensayos recientes, continuar, importar y comprobar la huella |
| `src/features/source/Sessions.tsx` | Ensayos recientes, avisos de "elige el audio" y "ya trabajaste en este ensayo" |
| `src/state/exporter.ts` | Opciones de guardado recordadas (con migración de las plantillas antiguas) y estado del guardado |
| `src/features/export/SaveBar.tsx` | Barra de guardado fija: opciones, Nombres, Guardar ZIP ▴ con vista previa, progreso, panel en móvil |
| `src/features/export/useSavePlan.ts` | Plan de archivos con las opciones de la barra; guardar una sola pista; descargar `.jamurai` |
| `src/i18n/` | Configuración de idiomas y traducciones |
| `src/state/preferences.ts` | Preferencia de tema |

## 1. Cabecera y pie

1. Logo de texto **"Jamurai"** (Archivo, anchura 125 %) con el eslogan **"Cut long audio files into tracks"**, que no se traduce.
2. Selector de idioma (Español / English).
   - **Instalar app** (botón de texto con icono) solo cuando el navegador ofrece instalar (`beforeinstallprompt`: Chrome, Edge, Android). En Firefox de escritorio y Safari no aparece.
3. Selector de tema: Sistema (por defecto, sigue `prefers-color-scheme`), Claro u Oscuro. Se recuerda entre visitas.
4. Enlace **"Apoya en Ko-fi"** (https://ko-fi.com/jamurai, pestaña nueva) siempre visible en cabecera y pie. No hay otros medios de donación.
5. Pie: "Tu audio no sale de este dispositivo.", Ko-fi y "Informa de un problema" (GitHub Issues del repo).

## 2. Idioma

1. Primera visita: español si el navegador está en cualquier variante de español; si no, inglés.
2. La elección manual se guarda en `localStorage` (`jamurai.language`) y gana a la del navegador.
3. El locale de antd y de `dayjs`, el atributo `lang` del documento y el título de la pestaña siguen al idioma.

## 3. Elegir audio

1. Estado vacío: zona de arrastrar y soltar con una cinta plana dibujada, "Suelta aquí la grabación del ensayo" y "Elegir archivo" (con aspecto de botón; toda la zona es el control, sin botones anidados). Debajo, los ensayos recientes (sección 9).
2. Acepta WAV/BWF/RF64, MP3, M4A/MP4 y AAC (`accept`), sin subir nada.
3. Con archivo elegido se muestra su nombre **sin la extensión** (solo se quita la última: `ensayo.12.dic.mp3` → `ensayo.12.dic`), su tamaño y "Cambiar archivo".
4. Elegir archivo no analiza nada: aparecen los ajustes de corte y el botón "Analizar ensayo". Cambiar de archivo cancela un análisis en curso.
5. Si ese audio ya tiene trabajo guardado (misma huella), en vez de los ajustes sale "Ya trabajaste en este ensayo (guardado el …)" con **Continuar donde lo dejé** o **Empezar de cero**. Empezar de cero no borra nada hasta la primera edición.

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

1. **Onda general** del ensayo completo, fija arriba al hacer scroll: cada pista pintada del color de su tag (azul si no tiene), cortes como diagonales amarillas, número de cada pista debajo (los trozos de una unión llevan el mismo número con letra: 03a, 03b), pista activa resaltada en azul y cabezal rojo. Clic → activa la pista de ese punto (o la más cercana), pone el cabezal ahí y la lleva a la vista (si suena, sigue sonando desde ahí).
2. **Fila de cada pista** (una unión es una sola fila): número (01, 02… sin huecos, solo filas no eliminadas), nombre, estrella de favorita, icono de enlace (sección 7.7), tag, onda propia, botón escuchar/pausar, tiempo y acciones.
   - Nombre: campo que se guarda con Enter **y al salir del campo**; Esc deshace lo escrito. Vacío = "Pista NN". **El tag nunca se usa como nombre**: nombre y tag se editan por separado. El nombre se usa al guardar.
   - Tag: uno por fila (para canciones, solos o lo que quieras), en un selector con el punto de color de cada tag del ensayo y, aparte, "Tags de otros ensayos" (el repertorio recordado). Escribir un nombre nuevo y pulsar Enter (o "Nuevo tag «…»" al pie de la lista) lo crea. La fila con tag se tiñe entera con un tono suave de su color (10 % en claro, 12 % en oscuro) y lleva una raya izquierda de 6 px; las ondas siguen en azul. El texto rojo de "Quitar" se oscurece (claro) o aclara (oscuro) en filas teñidas para mantener 4,5:1.
   - Tiempo: "duración al guardar" (de handle a handle) o, si es la pista del cabezal, "posición / duración" con "sonando" o "en pausa".
3. **Onda de la pista** con el tramo entre handles en color y el resto atenuado; se ve audio vecino a los lados (≥ 5 s) para poder ampliar. El corte original se marca con una línea discontinua si los handles se han movido. Clic en la onda → cabezal ahí.
4. **Handles** de inicio y final: un corchete fino amarillo sobre la onda ("[" al inicio, "]" al final, con los brazos hacia el audio que se queda) y una pestaña de agarre con dos ranuras en el centro; nunca tapan audio, para que no parezcan un hueco. Zona de agarre de 24 px, cursor ↔, se resaltan al pasar el ratón, con el foco o al arrastrar, y el tooltip "Arrastra para recortar". Se mueven con el ratón o el dedo, o con el teclado (foco + ←/→ 0,1 s, Mayús 1 s). Pueden salir del corte original para recuperar audio vecino; mínimo 0,5 s de pista. Si la pista está sonando, al soltar un handle (o tras moverlo con el teclado) vuelve a sonar desde el nuevo inicio, o desde 2 s antes del nuevo final, para oír el corte en tiempo real. Mientras se mueven o tienen el foco, una **lupa** flotante muestra ±2 s alrededor del corte con su tiempo exacto ("Corte en 5:05.4").
5. Al **Quitar** una pista (si estaba sonando, se para) sale un aviso "«Pista 02» está en Pistas eliminadas." con **Deshacer** durante 6 s.
6. Acciones: **Partir aquí** (en el cabezal, a ≥ 0,5 s de los bordes; la segunda mitad empieza sin nombre ni favorita), **Restablecer recorte** (vuelve al corte original), **Fundido de entrada / salida** (entrada de **2 s** y salida de **3 s**, cada uno como mucho la mitad de la pista, con curva cuadrática de volumen; tienen que durar más que los 0,5 s de silencio que deja el corte automático, o solo fundirían el silencio. Suena igual al escuchar y al guardar. Si la pista está sonando, al activar un fundido vuelve a sonar desde donde se oye: desde el inicio el de entrada, desde 2 s antes de que empiece el de salida; al desactivarlo sigue desde el cabezal. Se dibuja sobre la onda como una curva desde el handle, de su duración real, con un ancho mínimo de 28 px), **Quitar**.
7. **Uniones** de pistas de cualquier punto del ensayo (sustituyen a "Unir con la siguiente"):
   - Cada fila tiene un icono de enlace. Pulsarlo empieza una unión con esa pista; el icono de enlace de las demás filas pasa a ser "Añadir «…» al final de la unión", y cada pista marcada se añade al final, en el orden de marcado. Un aviso dentro de la onda general (fija) muestra el orden ("Uniendo: Pista 05 → Pista 02") y **Hecho**; Esc o volver a pulsar el icono del origen también terminan. Cada pista añadida es una edición (se deshace con Deshacer, que además termina la unión en curso).
   - Empalmes en seco: sin el silencio de en medio y sin fundido. Así suena, se ve y se guarda.
   - La unión es una sola fila con el número y el sitio de la primera pista marcada. Su nombre, tag, favorita y fundidos son los de esa pista (si le faltan nombre o tag, toma los de las añadidas; favorita si alguna lo era; el fundido de salida, de la última). Los fundidos se aplican solo en los extremos de la unión.
   - Encima de la onda: chips de trozos ("● 1 ✂ ● 2 ✂ ● 3", con el color de cada trozo en la onda), unas tijeras entre trozos para separarlos y **Separar todo**. Sin chip elegido, la onda muestra la unión entera (trozos seguidos, cada uno de su color, con un corte amarillo en cada empalme) y no tiene handles; al elegir un chip, la onda es la de ese trozo con sus handles, su lupa y **Quitar trozo N**.
   - **Quitar** quita la unión entera (va a eliminadas como un solo elemento y se restaura entera). **Quitar trozo** deja un enlace roto: la unión se parte en dos filas y la de delante muestra un icono de enlace roto rojo con **Restaurar pista**, **Enlazar con otra** (empieza una unión desde ahí) o **Quitar enlace**. Restaurar el trozo recompone la unión.
   - Nunca hay ciclos. **Partir aquí** también funciona dentro de una unión: lo que va detrás del cabezal pasa a ser una fila propia.
   - Modelo: cada pista guarda `next` (la siguiente de su unión o `null`); una unión es una cadena de pistas no eliminadas. El tiempo del cabezal cuenta desde el inicio de la fila.
8. **Pistas eliminadas (N)**, plegado: las quitadas (una unión quitada es un solo elemento) y los fragmentos cortos, con escuchar y **Restaurar** (vuelve a su sitio en orden del ensayo).
9. **Deshacer / Rehacer** (botones y ⌘Z / ⌘⇧Z, Ctrl+Z / Ctrl+Mayús+Z / Ctrl+Y) para todas las ediciones. **Resetear** vuelve a los cortes automáticos (con confirmación; se puede deshacer).
10. **Tags**: fila "Tags" encima de los filtros con un chip por tag (punto y borde de su color, nombre siempre visible y contador de filas), **Nuevo tag** (diálogo con el nombre) y un menú por chip con **Renombrar** (cambia todas sus pistas; si el nombre ya es de otro tag, se fusionan) y **Borrar** (con confirmación; sus pistas quedan sin tag). Todo se deshace con Deshacer. Colores por orden de creación, 8 por tema que se repiten, todos ≥ 3:1 sobre el fondo (test en `src/app/theme.test.ts`). La lista se guarda con la sesión y en el `.jamurai` (campo `songs`, que conserva ese nombre por compatibilidad); si falta, se rehace con los tags de las pistas. Los tags nuevos se recuerdan en el repertorio para próximos ensayos.
11. **Filtros**: por tag y "Solo favoritas". Si nada coincide: "Ninguna pista coincide con el filtro" con "Quitar filtro".
12. **Reproducción**: reproductor propio (Web Audio), una sola pista a la vez, siempre de handle a handle; una unión suena trozo tras trozo, sin huecos. Se decodifica por trozos de 4 s en un worker, nunca la pista entera. No hay URLs `blob:` de audio, así que no hay nada que liberar al quitar pistas o reanalizar.
13. **Atajos** (fuera de campos de texto y handles): Espacio escuchar/pausar, ←/→ ±5 s, ↑/↓ pista anterior/siguiente (si suena, pasa a sonar la nueva; el foco va a su botón de escuchar).

## 8. Guardar pistas

1. **Barra de guardado fija abajo** (sustituye al antiguo panel "Guardar pistas"), visible solo con pistas analizadas; se pega al borde inferior mientras el editor está en pantalla y respeta la zona segura. Arriba, el resumen ("3 pistas · 1:01 · 2,4 MB") y **Guardar ZIP ▴**; debajo, las opciones. Solo guarda las filas no eliminadas, de handle a handle, con sus fundidos. Una unión es un solo archivo: sus trozos en orden, pegados en seco (cada trozo se decodifica de una pasada).
2. **Formato**: WAV a la calidad original (mismos bits, coma flotante y frecuencia que el WAV de origen; 16 bit si el origen es comprimido; la calidad se ve al lado con un tooltip) o MP3 a 128, 192 o 320 kbps (por defecto 320). El MP3 es CBR, mono o estéreo (más de 2 canales se mezclan a estéreo) y a 48 kHz como mucho (96/88,2/192 kHz se reducen a la mitad o la cuarta parte).
3. **Normalizar volumen**: por defecto activada en MP3 y desactivada en WAV (se recuerda para cada formato). Mide el loudness integrado de cada pista (BS.1770, puertas de −70 LUFS y −10 LU) y la lleva a **−16 LUFS** sin que el pico pase de **−1 dB**; si no cabe, la pista queda más baja. Sin limitador. Tooltip con la explicación en puntos cortos.
4. **Solo favoritas** (desactivado si no hay ninguna) y **Una carpeta por tag** (activada por defecto: el tag decide la carpeta; las pistas sin tag van a la raíz).
5. **Fecha del ensayo**: la del chunk `bext` del WAV si existe, si no la fecha de modificación del archivo; editable (no se recuerda). Da nombre al ZIP y es el prefijo por defecto.
6. **Nombres de archivo ▾** (panel que se abre hacia arriba dentro de la barra, encima de las opciones; Esc lo cierra):
   - **Numerar**: No / En orden del ensayo (por defecto) / Dentro de cada tag (las pistas sin tag se numeran entre ellas). Siempre 2 dígitos; al guardar solo favoritas se mantienen los números reales.
   - **Prefijo común**: por defecto la fecha del ensayo; editable o vacío; "Usar la fecha" vuelve a ella.
   - **Añadir el tag al nombre** (por defecto no: el tag ya da la carpeta).
   - **Texto para favoritas**: por defecto "FAVORITA" (en inglés "FAVORITE"); vacío = nada.
   - **Carpeta principal** opcional, que lo contiene todo.
   - Resultado `[carpeta del tag/][prefijo - ][NN - ][tag - ]nombre[ FAVORITA].ext`; sin nombre → "Pista NN" (nunca el tag). El tag no se repite si coincide con el nombre. Ejemplo con el nombre real de la primera pista y "Volver a los valores por defecto".
   - Se quitan los caracteres que dan problemas en Windows/macOS/Linux y los repetidos reciben " (2)", " (3)"…
   - Se recuerdan entre visitas (`jamurai.export`, versión 2). Las tres plantillas antiguas se migran: "Fecha - Nº - Título" → numerar + prefijo fecha; "Nº - Título" → numerar sin prefijo; "Título" → ni número ni prefijo. Al pasar de canciones a tags (versión 2) se activa una vez "Una carpeta por tag" y se desactiva "Añadir el tag al nombre" para todos; después se recuerda lo que elijas.
7. **Datos del álbum ▾** (panel como el de Nombres; en móvil dentro de Opciones): metadatos dentro de cada archivo para reproductores, móviles, coches y programas de grabar CD.
   - **Escribir datos en los archivos** (activado por defecto). **Artista o grupo** y **Género** (sugerencias y texto libre) se recuerdan entre ensayos; **Álbum** (por defecto "Ensayo AAAA-MM-DD"; "Usar la fecha" vuelve a él) se guarda con la sesión. El año es la Fecha del ensayo. Ejemplo en vivo con la primera pista.
   - Título = nombre de la pista como en el archivo pero sin prefijo, número ni "FAVORITA" (con el tag delante si "Añadir el tag al nombre"); "Pista NN" sin nombre. Número = el del nombre del archivo (el real al guardar solo favoritas; el orden del ensayo si no se numera) / total de filas (o del tag si se numera dentro de cada tag). El tag va como agrupación.
   - **MP3**: ID3v2.3 delante del audio (Latin-1 o UTF-16): `TIT2`, `TPE1`, `TPE2` (= artista), `TALB`, `TCON`, `TYER` + `TDAT`, `TRCK` "N/total", `TIT1` y `GRP1` (agrupación; Apple Music lee `GRP1`), `TSSE` "Jamurai". No se usa la etiqueta de `mediabunny` (v2.4).
   - **WAV**: tras `data` (y su byte de relleno), `LIST/INFO` (`INAM`, `IART`, `IPRD`, `IGNR`, `ICRD`, `ITRK`, `ISFT`; Windows-1252, lo que no cabe pierde el acento o queda "?") y un chunk `id3 ` con la misma etiqueta; el tamaño RIFF los cuenta.
   - Todavía sin portada ni `.cue` para CD-Text (se pueden sacar después de los mismos datos).
8. **Guardar ZIP ▴**: botón partido; la flecha despliega hacia arriba, dentro de la barra y justo encima del botón, la **vista previa** (árbol de archivos del ZIP) y debajo **Guardar en una carpeta** (solo donde existe `showDirectoryPicker`, Chrome/Edge: crea dentro una carpeta `Jamurai_AAAA-MM-DD` con los archivos sueltos) y **Descargar proyecto .jamurai**.
9. **Guardar ZIP** (`Jamurai_AAAA-MM-DD.zip`, sin comprimir porque el audio no gana nada): se escribe en disco mientras se genera, nunca entero en memoria.
   - Chrome/Edge: diálogo "Guardar como" y escritura directa en el archivo elegido.
   - Firefox/Safari: se escribe en el almacenamiento privado del navegador (OPFS) y luego se descarga. Los temporales de más de una hora se borran al guardar de nuevo.
10. **Guardar** en cada fila (también en las uniones): guarda solo esa pista como archivo suelto (sin ZIP ni carpetas), con el formato, la normalización y el nombre que tendría en el ZIP.
11. Todo se hace en un Web Worker, decodificando el original de una pasada por trozo (sin saltos, así que sin clics en MP3/AAC). Mientras guarda, la barra muestra el archivo en curso, el progreso, el tiempo restante y **Cancelar guardado**, que borra lo escrito a medias. Al terminar, aviso en la barra: "N pistas guardadas en …" o "Guardada …".
12. Móvil (< 720 px): la barra muestra el resumen, **Opciones** (abre las opciones en un panel que sube desde abajo) y **Guardar ZIP ▴**.

## 9. Sesión, ensayos recientes y .jamurai

1. **Guardado automático** en IndexedDB, 0,4 s después de cada cambio y al ocultar la pestaña: nombre, tamaño y huella del audio, ajustes de corte, todas las pistas (recortes, partes, uniones y enlaces rotos, nombres, tags, favoritas, fundidos, eliminadas), la fecha de guardado elegida y el álbum si se cambió. Al elegir otro audio, fecha y álbum vuelven a los suyos. **Nunca el audio**. El análisis (envolvente, ≈ 6 MB por hora) se guarda aparte para continuar sin volver a analizar. El historial de deshacer no se guarda.
2. Huella del audio: SHA-256 del tamaño y del primer y último MB (rápida con archivos de 2 GB). Cambia si el archivo se recorta o se recodifica.
3. Los cortes automáticos sin tocar nunca sustituyen un trabajo guardado del mismo audio.
4. **Ensayos recientes** en el estado vacío (los 20 últimos, el más reciente primero): nombre, pistas, duración y cuándo se guardó, con **Continuar** y **Olvidar** (con confirmación; no toca el audio). Si el navegador no deja usar IndexedDB (ventana privada), se avisa.
5. **Continuar** pide el audio ("Elige el audio de «…» para continuar", con nombre y tamaño). Si el archivo no tiene la misma huella: "Este no es el audio de «…»" y no se carga.
6. **Descargar proyecto .jamurai** (en el desplegable de Guardar ZIP ▴): JSON con los mismos datos, sin audio ni análisis. Versión de formato **2** (añade `next` a cada pista; `exportAlbum` es opcional y los archivos sin él usan el álbum por defecto); los archivos y sesiones guardadas de la versión 1 se leen como pistas sin enlaces. **Abrir proyecto .jamurai** (en recientes) lo lee, valida cada campo (recortes dentro del audio, ajustes en rango, ids únicos, enlaces a pistas que existen, una sola entrada por pista y sin ciclos) y pide el audio igual que Continuar. Errores: no es un .jamurai, versión más nueva, dañado.

## 10. Instalable y sin conexión

1. Manifiesto: nombre "Jamurai", descripción con el eslogan, `display: standalone`, colores Graphite y Leader, icono propio (barras de onda con un corte de lápiz graso; versión maskable).
2. Service worker: precachea HTML, JS, CSS, fuentes, iconos y el codificador MP3. Tras la primera visita todo funciona sin conexión, workers incluidos. **Nunca cachea audio**: el audio viene del disco y no pasa por la red (la prueba e2e lo comprueba mirando las cachés).
3. Cuando hay versión nueva: aviso discreto arriba "Hay una versión nueva de Jamurai. Tu trabajo está guardado." con **Actualizar** (recarga con la versión nueva) o cerrar. Se busca actualización cada hora con la app abierta.

## 11. Aspecto y accesibilidad

1. Paleta: Leader `#F4F5F2`, Graphite `#1F2126`, Splice blue `#2B4FC4` / `#7D98F2` (primario y ondas; fuera del recorte `#C3CBE3` / `#3E4763`), Grease pencil `#F0B429` (cortes y handles), Cue red `#D43D2A` / `#F0604D` (cabezal y borrar). Colores propios para los trozos de una unión (4) y para los tags (8), en `src/app/theme.ts`.
2. Sin sombras, radios de 4–6 px, cifras tabulares en toda la app.
3. Foco visible con el color primario. Contraste WCAG AA comprobado con axe en claro y oscuro: texto secundario `#55585F` / `#AEB1B8`, placeholders `#5F6268` / `#9A9DA4`, texto de borrar Cue red (`#F26B59` en oscuro). Tooltips invertidos (Graphite con texto blanco en claro, Leader con texto Graphite en oscuro) que se abren también con el foco del teclado. Con `prefers-reduced-motion` se anulan animaciones y transiciones.
4. Responsive hasta 360 px: por debajo de 720 px cada pista se apila (número y nombre, onda a todo el ancho, tiempo, acciones).
5. Handles con `role="slider"`, nombre accesible ("Inicio de Ruta 66") y valor en texto; onda general con descripción; botones de escuchar con el nombre de la pista; sliders de ajustes con nombre y valor con unidad.
