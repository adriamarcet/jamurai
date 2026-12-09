# Jamurai — design doc de features (en construcción)

Fusión de Jamurai (repo React) y la propuesta 0.3.34 del hermano. Se decide feature a feature con Adrià.

## Decisiones

### 1. Detección de silencio
- Controles: umbral (−60 a −20 dB, por defecto −20) y duración mínima de silencio (1–10 s, por defecto 1 s), con slider y campo numérico.
- Se analizan todos los canales: hay silencio solo si todos están por debajo del umbral.
- Medición por energía (RMS) en ventanas de ~50 ms, no muestra a muestra, para que picos aislados o ruido de fondo no rompan un silencio.
- Sin sugerencia automática de umbral (por ahora).

### 2. Pistas cortas
- Ajuste "duración mínima de pista", por defecto 10 s (configurable junto al umbral).
- Los fragmentos más cortos NO se descartan: van ocultos a "Pistas eliminadas" (no salen en la lista ni se exportan) y se pueden restaurar, p. ej. para unirlos a la pista vecina (final de canción partido por un parón).

### 3. Audios largos y memoria
- Fuentes reales: móvil (probablemente M4A/AAC, p. ej. Notas de voz de iPhone) y grabadora Tascam (normalmente WAV/BWF 16/24 bit; puede grabar MP3). Ensayos de 1–2 h.
- WAV (incl. 24 bit, RF64/BWF) se lee por bloques en un worker, sin cargarlo entero en RAM.
- MP3/M4A/AAC también se decodifican por trozos (WebCodecs o ffmpeg.wasm), sin el límite de 32 MB de la propuesta ni "usa la app de Mac".
- Pendiente de confirmar: formato real del móvil y de la Tascam.

### 4. Cancelar análisis
- Botón "Cancelar análisis" que detiene el proceso y libera memoria/workers.
- Barra de progreso real (% y tiempo restante estimado), no el 0 % fijo actual.

### 5. Ajuste manual de cortes
- Handles de inicio/final por pista + lupa (onda ampliada alrededor del corte) + "Duración al guardar" + "Restablecer recorte" (como la propuesta).
- Los handles pueden salir del corte original para recuperar audio vecino (count-in, cola de platillo).
- "Partir aquí": divide la pista en el punto del cursor de reproducción.
- Fundido de entrada/salida opcional (~0,5 s).

### 6. Unir y separar pistas
- Solo pistas consecutivas: botón "Unir con la siguiente" entre dos pistas seguidas → una pista continua que incluye el silencio intermedio.
- Se deshace con "Partir aquí" (feature 5).
- NO se incluye el sistema de enlaces arbitrarios de la propuesta (unir trozos no adyacentes, fragmentos editables dentro de una unión, enlaces rotos).

### 7. Pistas eliminadas y deshacer
- "Quitar" mueve la pista a la sección "Pistas eliminadas" (plegada por defecto), con escucha y "Restaurar"; incluye los fragmentos <10 s. Restaurar la devuelve a su posición original.
- Historial deshacer/rehacer (Cmd+Z / Cmd+Shift+Z + botones) para todas las ediciones: recortes, partir, unir, quitar, renombrar.
- "Resetear" vuelve a los cortes automáticos originales.

### 8. Destacadas y tags
- Estrella por pista (= mejor toma) y un tag por pista (= canción), como la propuesta.
- Repertorio recordado: los tags creados se guardan en el navegador para próximos ensayos.
- Filtrar la lista por tag o "solo destacadas".
- Opción de guardar solo las destacadas.

### 9. Reproductor y onda
- Onda general del ensayo completo arriba de la lista con marcas de los cortes; clic para saltar y resaltar la pista.
- Reproductor propio integrado en la onda de cada pista (play/pausa, tiempo), en vez del <audio> nativo.
- Atajos: espacio play/pausa, ←/→ ±5 s, ↑/↓ pista anterior/siguiente. Sin botón "+10 s" (se asume que con las flechas basta).
- Solo suena una pista a la vez; la reproducción respeta el recorte (de handle a handle).
- Comprobar que las pistas cortas muestran onda y duración (en la propuesta salían vacías / 0:00).

### 10. Formatos de exportación
- WAV conservando la calidad original (16/24 bit o float).
- MP3 con calidad a elegir: 128 / 192 / 320 kbps.
- Sin AIFF.
- **Normalizar volumen**: casilla opcional al exportar. Por defecto activada en MP3 y desactivada en WAV.
  - Método: igualar el volumen percibido (loudness) de cada pista a un mismo nivel, sin superar nunca −1 dB de pico (si no cabe, la pista queda algo más baja; nunca satura).
  - Junto a la casilla, una indicación (texto de ayuda / tooltip) en puntos cortos:
    - Iguala el volumen de todas las pistas.
    - Útil en MP3 para escuchar y compartir.
    - En WAV, mejor sin normalizar si vas a mezclar o archivar: conserva el audio tal cual.
    - Una canción suave sonará tan fuerte como una cañera.
    - Nunca distorsiona: no pasa de −1 dB de pico.

### 11. Guardado
- Navegadores objetivo: Firefox (Adrià) y Chrome (hermano). Firefox NO tiene selector de carpetas (File System Access API).
- Opción principal en todos los navegadores: **ZIP en streaming** escrito a disco mientras se genera (sin el límite de 128 MB en memoria), válido para ensayos de 1–2 GB.
- "Guardar en carpeta" (archivos sueltos) solo se muestra donde el navegador lo soporta (Chrome/Edge); en Firefox no aparece.
- Subcarpetas por tag (dentro del ZIP o de la carpeta), cancelar guardado a medias, recordar opciones, vista previa del árbol de archivos en panel plegable.

### 12. Nombres de archivo
- Plantilla por defecto: `AAAA-MM-DD - NN - <tag o nombre> FAVORITA.ext` (p. ej. `2026-12-09 - 03 - Canción 1 FAVORITA.mp3`). "FAVORITA" solo en pistas destacadas; texto en vez de símbolo ★ para evitar problemas con programas que llevan mal los símbolos.
- Fecha del ensayo tomada de los metadatos/fecha del archivo original, editable.
- Numeración de orden con dos dígitos para que el orden alfabético = orden del ensayo. Nombres repetidos reciben sufijo automático.
- Unos pocos presets de plantilla + vista previa (la de la feature 11).
- ZIP: `Jamurai_AAAA-MM-DD.zip` (nombre base `Jamurai_`, sustituye a `SplitterJams_`).
- Descartado: etiqueta de color verde de Finder (macOS). Un navegador no puede poner tags de Finder a un archivo descargado; solo funcionaría con trucos dentro del ZIP (AppleDouble) al descomprimir con la Utilidad de Archivos de Mac, y no en Windows/Linux ni en archivos sueltos. Posible idea futura.

## Bugs conocidos a corregir
Del repo actual (ver CLAUDE.md, secciones [Comportamiento actual]):
- Renombrar pista y salir del campo sin pulsar Enter (blur): el nombre nuevo se ve y se usa en la descarga individual, pero no en el ZIP. Debe guardarse también al salir del campo.
- El nombre del archivo se corta en el primer punto (`ensayo.12.dic.mp3` → `ensayo`); debe quitarse solo la extensión.
- Campo de duración mínima sin validar al escribir a mano (vacío → NaN).
- Progreso siempre al 0 % y mensajes de fin/error que no llegan a verse.
- Numeración de pistas con huecos (1, 3, 4…) al descartar/quitar.
- URLs blob: no liberadas al quitar una pista o reprocesar (fuga de memoria).
De la propuesta del hermano:
- Pistas cortas (~5 s) con la onda vacía y el reproductor en 0:00 / 0:00 (visto en captura; pendiente de confirmar si era carga lenta).

### 13–14. Sesión y proyecto .jamurai (fusionadas)
- Guardado automático continuo de la sesión en el navegador (nombres, tags, favoritas, recortes, partes/uniones, eliminadas). Nunca el audio.
- Al volver: "Continuar con <ensayo>" → pide el audio original y verifica que es el mismo (huella/hash) antes de aplicar.
- Lista de ensayos recientes (no solo el último).
- Exportar/importar `.jamurai` (solo metadatos) para pasar el trabajo a otra persona u ordenador con el mismo audio.

### 15. Instalable y sin conexión
- PWA instalable (botón solo donde el navegador lo soporta; Firefox escritorio no instala, Chrome sí).
- Funciona sin conexión tras la primera carga (service worker con caché de recursos públicos, nunca audio).
- Aviso discreto "Hay una versión nueva · Actualizar"; seguro gracias al guardado automático de sesión.

### 16. Donaciones y contacto
- Solo Ko-fi (ko-fi.com/jamurai): botón discreto en cabecera y pie, visible siempre (no solo tras elegir archivo).
- Se eliminan Bizum y PayPal de la propuesta (datos del hermano).
- Contacto: pendiente de decidir (correo o enlace a GitHub Issues); no usar el correo del hermano sin acordarlo.

### 17. Aspecto
- La interfaz se rehace con **Ant Design** (antd v6, https://ant.design/components/overview/) sobre React: botones, sliders, selects, modales, notificaciones (Deshacer), Collapse (eliminadas, opciones de guardado), Tree (vista previa de carpetas), Progress, Upload.Dragger (zona de subida), Tag, Rate/estrella, Tooltip (ayudas como la de normalizar).
- Tema claro/oscuro con los algoritmos de tema de antd (automático según el sistema + interruptor manual). Locale de antd acorde al idioma elegido.
- La onda, los handles de recorte, la lupa y la onda general siguen siendo componentes propios (canvas); se estilan con los tokens del tema de antd.
- Fuentes servidas desde la propia app (sin Google Fonts), para offline y privacidad.
- Eslogan: **"Cut long audio files into tracks"** (junto al logo Jamurai).
- Idioma: **español e inglés** con selector; por defecto el idioma del navegador (inglés si no es español). i18n desde el principio (todos los textos en archivos de traducción) + locale de antd correspondiente.

### 18. Stack y código
- Base: el repo React actual (React + TypeScript + Vite, actualizado). Se reescribe la app encima; el código del hermano solo sirve como referencia de ideas/lógica (su React está minificado, sin fuente).
- Ant Design 6; se elimina Tailwind (un solo sistema de estilos).
- Web Workers para análisis, codificación MP3 y generación del ZIP (la UI no se congela).
- Librerías mantenidas para MP3 y ZIP en streaming.
- Deploy en Netlify como hasta ahora.

### 19. Tests
- Vitest (unitarios): detección de silencio con audios sintéticos, lectura/escritura WAV 16/24 bit, plantilla de nombres, serialización de sesión/.jamurai, deshacer/rehacer.
- Playwright (e2e) en Chrome y Firefox: subir audio corto generado → procesar → recortar → unir → favorita → exportar ZIP y verificar contenido.
- GitHub Actions en cada PR, bloqueando el merge si fallan (repo público: sin coste).
- Prueba manual de rendimiento con un ensayo real de 1–2 h antes de cada versión.
