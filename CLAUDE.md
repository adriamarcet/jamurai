# Jamurai — funcionalidades (source of truth)

Web app para subir una grabación larga (p. ej. un ensayo) y dividirla en pistas cortando por los silencios.
Este documento describe **lo que la app hace hoy** (rama `main`, desplegada en https://jamurai.netlify.app).
Cualquier cambio de código debe mantener estas funcionalidades salvo que se decida cambiarlas explícitamente; si se cambian, actualiza este archivo en el mismo commit.

Las secciones marcadas **[Comportamiento actual]** describen cosas que hace el código tal cual, aunque parezcan bugs. No las "arregles" sin decidirlo antes.

## Stack y ejecución

- React 18 + TypeScript + Vite 5 + Tailwind CSS. Todo ocurre en el navegador: no hay backend ni se sube nada a ningún servidor.
- Dependencias clave: `jszip` (ZIP), `file-saver` (descarga del ZIP). Audio con Web Audio API (`AudioContext` / `webkitAudioContext`).
- `npm run dev` (puerto 5173), `npm run build` → `dist/`. Deploy en Netlify (`netlify.toml`: Node 18, redirect SPA `/* → /index.html`, cabeceras de seguridad y CSP).
- Sin tests.

## Mapa de archivos

| Archivo | Qué contiene |
|---|---|
| `src/App.tsx` | Layout, zona de subida, panel de configuración, estado de proceso, cabecera de resultados, descarga ZIP, reset |
| `src/hooks/useAudioProcessor.ts` | Decodificar, detectar silencios, cortar, generar pistas, mensajes de estado, quitar pista, limpiar |
| `src/utils/audioUtils.ts` | `detectSilences` y `exportBufferToWav` (WAV PCM 16-bit) |
| `src/components/AudioTrack.tsx` | Tarjeta de cada pista: nombre editable, botones, forma de onda, reproductor |
| `src/components/AudioVisualizer.tsx` | Forma de onda en `<canvas>` con cabezal de reproducción y clic para saltar |
| `src/types/index.ts` | Tipos `AudioTrack`, `AudioProcessingConfig`, `ProcessingStatus`, `StatusMessage` |

## 1. Cabecera y layout

1. Logo de texto **"Jamurai"** (fuente BIZ UDPMincho de Google Fonts) con líneas degradadas arriba y abajo.
2. Titular: "Cut your long audio tracks ~~with~~ by **Silence**" ("with" tachado, "Silence" en azul).
3. Pie: "Desarrollado con ❤️ para músicos".
4. Tema claro/oscuro automático según la preferencia del sistema (`darkMode: 'media'`); no hay selector manual.
5. Diseño responsive: en móvil la zona de subida y la configuración van apiladas; en escritorio, en dos columnas.

## 2. Subida de archivo

1. Zona de arrastrar y soltar con borde discontinuo; el borde se pone azul al pasar un archivo por encima.
2. Clic en la zona abre el selector de archivos (`accept="audio/*"`).
3. Al soltar, solo se acepta si el MIME empieza por `audio/`; si no, se ignora sin aviso.
4. Estado vacío: icono + "Arrastra tu archivo de audio aquí" + texto explicativo.
5. Con archivo elegido: check verde, nombre del archivo sin extensión y "Archivo seleccionado correctamente".
   - **[Comportamiento actual]** el nombre se corta en el primer punto (`name.split('.')[0]`): `ensayo.12.dic.mp3` → `ensayo`.
6. Elegir archivo **no** procesa nada: hay que pulsar "Procesar Audio".

## 3. Configuración

1. **Umbral de silencio**: slider de −60 dB a −20 dB, paso 5, por defecto **−20 dB**. Se muestra el valor ("-20 dB").
2. **Duración mínima de silencio**: campo numérico en ms, por defecto **1000**, min 1000, max 10000, paso 100. Ayuda: "Milisegundos (1000 ms = 1 segundo)".
   - **[Comportamiento actual]** min/max solo limitan las flechas; si se escribe a mano no se valida (un campo vacío da `NaN`).
3. Los botones **"Procesar Audio"** (azul) y **"Apóyanos en Ko-fi"** (rojo coral, enlace a https://ko-fi.com/jamurai en pestaña nueva) solo aparecen cuando hay un archivo elegido.
4. Si se pulsa Procesar sin archivo: `alert('Por favor, selecciona un archivo de audio.')`.

## 4. Procesado (algoritmo de corte)

1. Se lee el archivo entero en memoria y se decodifica con `decodeAudioData` (todo en RAM del navegador).
2. Detección de silencio **muestra a muestra sobre el canal 0** (izquierdo):
   - umbral lineal = `10^(dB/20)`; una muestra es "silencio" si `|x| < umbral`.
   - un tramo cuenta como silencio si dura ≥ la duración mínima.
   - también cuenta un silencio al final del archivo.
3. Puntos de corte = inicio del archivo + **el final** de cada silencio + final del archivo.
   - **[Comportamiento actual]** el silencio queda al final de la pista anterior; no se recorta.
4. Se descartan los fragmentos de **menos de 5 segundos**.
5. Cada pista conserva todos los canales y el sample rate original, y se exporta como **WAV PCM 16-bit** (`audio/wav`) con una URL `blob:`.
6. Al volver a procesar, se borran las pistas anteriores de la lista.
7. Durante el proceso el botón pasa a "Procesando..." con spinner y queda desactivado.

## 5. Estado del proceso

1. Mientras procesa se ve una tarjeta con spinner, un porcentaje y el mensaje actual (`aria-live="polite"`).
2. Debajo, el historial de mensajes anteriores en orden inverso y cada vez más transparentes.
3. Mensajes: "Decodificando audio...", "Analizando silencios...", "Determinando puntos de corte...", "Extrayendo canciones...", "Preparando pista N de M...", y mensajes motivacionales al azar (🎵 🔍 ✨ 🎸 🎼).
4. Al terminar: "¡Listo! Se han extraído N pistas." (tras una pausa de 500 ms). Si falla: "Error al procesar el audio".
   - **[Comportamiento actual]** la tarjeta solo se ve mientras procesa, así que el mensaje final y el de error no llegan a verse.
   - **[Comportamiento actual]** el porcentaje se calcula como `tracks.length / (tracks.length + 1)` y las pistas solo se publican al final, así que muestra siempre 0%.

## 6. Lista de resultados

1. Cabecera **"Jamurai cuts: N"** con el número de pistas actuales.
2. La cabecera se queda fija arriba al hacer scroll (con sombra y fondo translúcido), con un hueco para que el contenido no salte.
3. **Descargar Todas** (verde): genera `SplitterJams_<nombre>.zip` con todas las pistas como `<nombre de la pista>.wav`. Si no hay pistas, alert; si falla, alert "Error al descargar las canciones. Inténtalo de nuevo.".
4. **Resetear** (gris): vacía el selector de archivo, el nombre, las pistas y el estado, y libera las URLs `blob:`.

## 7. Tarjeta de cada pista

1. Número en un círculo (`index + 1`).
   - **[Comportamiento actual]** el número es la posición del fragmento antes de descartar los de < 5 s y no se renumera al quitar pistas, así que puede haber huecos (1, 3, 4…).
2. Nombre por defecto `<nombre original>_cut<N>`.
3. **Editar** (lápiz): convierte el nombre en un campo de texto. **Enter** guarda el nombre (se usa en la descarga individual y en el ZIP).
   - **[Comportamiento actual]** si sales del campo sin pulsar Enter (blur), el nombre nuevo se ve en la tarjeta y se usa en la descarga individual, pero **no** en el ZIP.
4. **10s**: avanza 10 segundos. Solo está activo mientras la pista suena.
5. **Descargar** (verde): descarga esa pista como `<nombre>.wav`.
6. **Quitar** (rojo): saca la pista de la lista (sin confirmación). Si no quedan pistas, la lista desaparece.
7. **Forma de onda**: canvas a todo el ancho, 100 px de alto, onda verde (`rgb(0,255,127)`) sobre azul (`rgb(25,75,125)`), normalizada al pico de la pista; se redibuja al cambiar el ancho de la ventana. Muestra "Loading waveform..." mientras carga y "No waveform data" si falla.
8. **Cabezal rojo** en la forma de onda que sigue la reproducción; **clic en la onda** salta a ese punto.
9. Reproductor nativo `<audio controls>` (play/pausa, barra de progreso, tiempo actual / total, volumen).
10. Solo suena una pista a la vez: al dar play en una se pausan las demás.

## 8. Límites conocidos

- Los ensayos largos (1–2 h) se decodifican enteros en memoria y se duplican al cortar; puede ser lento o fallar en el navegador.
- La detección no usa ventanas ni RMS: un solo pico por encima del umbral rompe un silencio, y solo se mira el canal izquierdo.
- No hay ajuste manual de los puntos de corte, ni unir o partir pistas.
- No se liberan las URLs `blob:` al quitar una pista ni al reprocesar (solo con Resetear).
