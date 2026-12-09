# Jamurai: funcionalidades (fuente de verdad)

Web app gratuita, sin backend, para músicos: subes la grabación larga de un ensayo y la app la divide en pistas cortando por los silencios. Todo el audio se procesa en el dispositivo; nunca se sube nada.

Este documento describe **lo que hace la app en esta rama**. Lo que falta por construir está en [`docs/design-features.md`](docs/design-features.md) (design doc, fuente de verdad de lo que hay que construir) y el plan en [`docs/PLAN.md`](docs/PLAN.md). Cada PR actualiza este archivo: sustituye el comportamiento antiguo por el nuevo.

> Estado: **reescritura en curso, fase 0 (base)**. Todavía no analiza ni corta audio. La versión anterior (React + Tailwind) se ha retirado de esta rama.

## Stack y ejecución

- React 19 + TypeScript 6 (strict, `noUncheckedIndexedAccess`) + Vite 8.
  - TypeScript 7 todavía no es compatible con `typescript-eslint`; se sube cuando lo sea.
- Ant Design 6 como sistema de componentes, personalizado vía `ConfigProvider` (`src/app/theme.ts`). Sin Tailwind.
- i18n con `react-i18next`: español e inglés. Textos en `src/i18n/locales/{es,en}.json`; ningún texto de interfaz va en el código.
- Estado con `zustand` (preferencias persistidas en `localStorage` con la clave `jamurai.preferences`).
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
4. Todavía no hay análisis: llega en la fase 1.

## 4. Aspecto y accesibilidad

1. Paleta: Leader `#F4F5F2`, Graphite `#1F2126`, Oxide `#6B3F2A` / `#D8B79C` (onda), Splice blue `#2B4FC4` / `#7D98F2` (primario), Grease pencil `#F0B429` (cortes y handles), Cue red `#D43D2A` / `#F0604D` (cabezal y borrar).
2. Sin sombras, radios de 4–6 px, cifras tabulares en toda la app.
3. Foco visible con el color primario. Con `prefers-reduced-motion` se anulan animaciones y transiciones.
4. Responsive hasta 360 px.
