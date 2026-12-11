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
- Uniones arbitrarias, como en la propuesta del hermano pero simplificadas. Sustituyen a "Unir con la siguiente", que desaparece.
- Cada fila tiene un icono de enlace. Pulsarlo empieza una unión con esa pista; cada pista que se marca después con su icono se añade **al final**, en el orden de marcado, venga de donde venga del ensayo. Esc o "Hecho" terminan. Un aviso muestra el origen y el orden ("Pista 05 → Pista 02").
- Empalmes en seco: sin el silencio de en medio y sin fundido.
- La unión es una sola pista: un número, nombre, tag, favorita y fundidos en los extremos. Ocupa el sitio y el número de la primera pista marcada.
- En la fila, chips de trozos ("1 · 2 · 3", cada uno con su color en la onda) y unas tijeras entre trozos para separar; "Separar todo" deshace la unión entera.
- Recorte solo por trozo: al elegir un chip se ve la onda de ese trozo con sus handles. Sin handles para la unión entera.
- Quitar la unión la manda entera a eliminadas. Quitar un solo trozo deja un enlace roto (icono rojo) y la unión sale como dos pistas; el enlace roto ofrece Restaurar pista, Enlazar con otra o Quitar enlace.
- Sin ciclos. "Partir aquí" sigue funcionando, también dentro de una unión.
- Modelo: cada pista guarda la siguiente (`next`); una unión es una cadena de pistas no eliminadas. Así deshacer/rehacer, el guardado automático y el `.jamurai` funcionan igual.

### 7. Pistas eliminadas y deshacer
- "Quitar" mueve la pista a la sección "Pistas eliminadas" (plegada por defecto), con escucha y "Restaurar"; incluye los fragmentos <10 s. Restaurar la devuelve a su posición original.
- Historial deshacer/rehacer (Cmd+Z / Cmd+Shift+Z + botones) para todas las ediciones: recortes, partir, unir, quitar, renombrar.
- "Resetear" vuelve a los cortes automáticos originales.

### 8. Destacadas y tags
- Estrella por pista (= mejor toma) y un tag por pista. Un tag sirve para canciones o para cualquier otra cosa (solos, versiones…); por eso se llama "Tag" y no "Canción".
- **Nombre y tag son independientes**: el nombre de la pista es "Pista NN" hasta que lo escribes; el tag nunca se usa como nombre. El tag decide la carpeta al guardar.
- Fila "Tags" encima de la lista con chips de color: contador de pistas, renombrar (cambia todas sus pistas) y borrar (sus pistas quedan sin tag). Se crean ahí o desde el selector de cada pista ("+ Nuevo tag…").
- Selector por pista con un punto de color. La fila entera se tiñe con un tono suave del color de su tag (raya izquierda de 6 px), para navegar mejor; las ondas de la fila siguen en azul. La onda general se pinta del color de cada tag.
- Color estable por orden de creación, con contraste AA en claro y oscuro; el nombre siempre visible (nunca solo el color).
- Repertorio recordado: los tags se guardan en el navegador como sugerencias para próximos ensayos.
- Filtrar la lista por tag o "solo favoritas". Opción de guardar solo las favoritas.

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
- **Barra fija abajo**, visible solo con pistas analizadas, que sustituye al panel "Guardar pistas". Las acciones de cada pista se quedan en su fila.
- Contenido de la barra: resumen (N pistas · duración · tamaño), formato WAV / MP3 128-192-320, Normalizar, Solo favoritas, Carpeta por tag, Nombres ▾, fecha y **Guardar ZIP ▴**: botón partido cuya flecha despliega hacia arriba, pegada al botón, la vista previa (árbol) y debajo "Guardar en una carpeta" (si el navegador lo permite) y "Descargar proyecto .jamurai".
- Durante el guardado, la barra muestra el progreso y Cancelar.
- Móvil (< 720 px): resumen + Guardar ZIP ▴; las opciones en un panel que sube desde abajo; respeta la zona segura.
- Botón "Guardar" en cada fila (también en las uniones) que guarda solo esa pista con las opciones de la barra.
- **ZIP en streaming** escrito a disco mientras se genera, válido para ensayos de 1–2 GB. "Guardar en carpeta" solo donde el navegador lo soporta (Chrome/Edge).
- Una carpeta por tag, activada por defecto: el tag decide la carpeta. Las pistas sin tag van a la raíz.

### 12. Nombres de archivo
- Desplegable "Nombres" en la barra de guardado, sin plantillas fijas:
  - Numerar: no / en orden del ensayo (por defecto) / dentro de cada tag. Siempre 2 dígitos.
  - Prefijo común: por defecto la fecha del ensayo (de los metadatos o la fecha del archivo), editable.
  - Añadir el tag al nombre (por defecto no: el tag ya da la carpeta).
  - Texto para favoritas: por defecto "FAVORITA" (texto en vez de ★ para evitar problemas); vacío = nada.
  - Carpeta principal opcional.
- Resultado: `[carpeta del tag/][prefijo - ][NN - ][tag - ]nombre[ FAVORITA].ext`. Sin nombre → "Pista NN" (nunca el tag).
- Nombres repetidos reciben sufijo automático. Vista previa en el desplegable de Guardar ZIP.
- ZIP: `Jamurai_AAAA-MM-DD.zip`.
- Descartado: etiqueta de color verde de Finder (macOS). Un navegador no puede poner tags de Finder a un archivo descargado.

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
