# Plan de implementación — Cambio de ícono de la PWA

> [!TIP]
> **Estado: Implementado y verificado (2026-12-17 — Decisión 156).**
> Los diseños definitivos (estrella degradada sobre fondo `#FDF6EA` para PWA/pestañas y logo completo con nombre en `public/brand/` y `public/email/`) fueron adaptados, integrados en `apps/web` y validados mediante build, guardrails, pruebas unitarias y Playwright. Queda únicamente la comprobación visual opcional en dispositivos físicos Android/iOS tras promover `work/desarrollo` a `master`.

## 1. Ficha técnica y referencias

| Campo | Detalle |
| --- | --- |
| **Estado del plan** | Implementado y verificado (2026-12-17) |
| **Rama objetivo** | `work/desarrollo` |
| **Aplicación afectada** | Frontend Web (`apps/web`) |
| **Impacto en backend / BD** | Ninguno (cambio 100 % frontend y de configuración estática en `apps/web`) |
| **Referencias de autoridad** | [CONTEXT.md §8, §14 (decisiones 135, 146, 149, 150 y 156) y §16](../.agents/CONTEXT.md), [architecture-overview.md §3.8 y §10](./architecture-overview.md), [SPEC-09-pwa-offline-a11y.md (RF-1, RF-2, RF-3, RF-5, RF-7, Q-05)](../specs/SPEC-09-pwa-offline-a11y.md), [SPEC-11-calidad-y-correcciones.md (RF-7, QA-03)](../specs/SPEC-11-calidad-y-correcciones.md) |

---

## 2. Diagnóstico del estado actual

*(Resumen histórico previo a la implementación del 2026-12-17: la PWA utilizaba PNGs mínimos de marcador de posición, conservaba `theme_color: "#4f46e5"` en `manifest.webmanifest` y un SVG legado de brújula en `src/app/icon.svg`.)*

### 2.1 Inventario final de íconos y metadatos implementados

| Archivo | Dimensiones / Formato implementado | Peso | Rol en el sistema | Estado |
| --- | --- | --- | --- | --- |
| `apps/web/public/icons/icon-192.png` | `192 × 192 px`, PNG RGB | 13 KiB | Ícono estándar Android/Chrome (`purpose: "any"`, solo estrella) | Implementado |
| `apps/web/public/icons/icon-512.png` | `512 × 512 px`, PNG RGB | 57 KiB | Ícono alta resolución / *splash screen* (`purpose: "any"`, solo estrella) | Implementado |
| `apps/web/public/icons/icon-512-maskable.png` | `512 × 512 px`, PNG RGB opaco | 42 KiB | Ícono adaptable Android (`purpose: "maskable"`, zona segura ~64 %) | Implementado |
| `apps/web/public/icons/apple-touch-icon.png` | `180 × 180 px`, PNG RGB opaco | 11 KiB | Ícono iOS / iPadOS «Agregar a pantalla de inicio» (sin transparencia) | Implementado |
| `apps/web/public/favicon.ico` | `16 × 16` + `32 × 32 px`, ICO | 1.8 KiB | Favicon clásico en pestañas (solo estrella) | Implementado |
| `apps/web/src/app/icon.svg` | *(Retirado)* | — | Retirado para evitar que el SVG legado sobreescriba el nuevo favicon en pestañas | Retirado |
| `apps/web/public/brand/upward-english-logo*.png` | `256`, `512` y `1024 px`, PNG RGB | 25 / 64 / 185 KiB | Logo completo con nombre «Upward English» para uso dentro de la app (excluido de precaché SW) | Listo |

### 2.2 Alineación visual aplicada

- `apps/web/public/manifest.webmanifest` ahora fija `"id": "/"`, `"background_color": "#FDF6EA"` y `"theme_color": "#FDF6EA"`.
- `apps/web/src/app/layout.tsx` sincroniza `viewport.themeColor: '#FDF6EA'` y declara `/favicon.ico` y `/icons/icon-192.png` junto a `/icons/apple-touch-icon.png`.
- `apps/web/public/_headers` añade `Cache-Control: public, max-age=3600, must-revalidate` para `/manifest.webmanifest` sin alterar `/_next/static/*` ni `/sw.js`.
- `apps/web/vite.config.ts` excluye `"email/**"` y `"brand/**"` de `globIgnores` en Serwist para mantener el precaché liviano.

---

## 3. Insumos recibidos y decisiones cerradas (Decisión 156)

### 3.1 Matriz de archivos gráficos validados

| Archivo destino | Tamaño exacto | Formato y canal alfa | Requisitos de diseño | Peso final |
| --- | --- | --- | --- | --- |
| `apps/web/public/brand/upward-english-logo-1024.png` | `1024 × 1024 px` | PNG RGB | Fuente maestra limpia con nombre «Upward English» | 185 KiB |
| `apps/web/public/icons/icon-192.png` | `192 × 192 px` | PNG RGB | Estrella centrada sin texto | 13 KiB |
| `apps/web/public/icons/icon-512.png` | `512 × 512 px` | PNG RGB | Estrella de alta densidad para instalación y *splash screen* | 57 KiB |
| `apps/web/public/icons/icon-512-maskable.png` | `512 × 512 px` | PNG RGB **sin transparencia** | Estrella centrada en zona segura (~64 %) con fondo sólido `#FDF6EA` de borde a borde | 42 KiB |
| `apps/web/public/icons/apple-touch-icon.png` | `180 × 180 px` | PNG RGB **totalmente opaco** | Fondo sólido `#FDF6EA` sin canal alfa | 11 KiB |
| `apps/web/public/favicon.ico` | `16 × 16` y `32 × 32 px` | ICO multi-resolución | Estrella centrada para pestañas | 1.8 KiB |

### 3.2 Decisiones cerradas

- [x] **Entrega de los 4 PNG definitivos** (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`) con dimensiones y opacidad verificadas.
- [x] **Alcance en pestañas del navegador:** renovado `apps/web/public/favicon.ico` con la estrella y retirado `apps/web/src/app/icon.svg` para evitar conflicto con la brújula legada; `UpwardCompassEmblem` dentro de la app se conserva intacto hasta la integración de marca interna (las variantes con nombre quedaron en `apps/web/public/brand/`).
- [x] **Paleta del sistema (`theme_color` y `background_color`):** unificada en `#FDF6EA` en `apps/web/public/manifest.webmanifest` y `viewport.themeColor` en `apps/web/src/app/layout.tsx`, además de `"id": "/"` en el manifest.
- [x] **Estrategia de invalidación en caché de móviles:** se mantienen rutas limpias (`/icons/icon-*.png`) respaldadas por hashes de revisión de Serwist y `Cache-Control: public, max-age=3600, must-revalidate` para `/manifest.webmanifest`.

---

## 4. Mapa completo de integración

El cambio del ícono atraviesa varias capas de `apps/web`. Cada punto debe revisarse en conjunto para mantener intactas la seguridad, el offline y las pruebas automatizadas.

### 4.1 Activos públicos (`apps/web/public/icons/`)

- Se conservarán exactamente los nombres de archivo existentes (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png` y, si aplica, `favicon.ico`) para preservar la compatibilidad con accesos directos existentes, reglas de precaché y pruebas unitarias/E2E.

### 4.2 Manifiesto web (`apps/web/public/manifest.webmanifest`)

De acuerdo con `SPEC-09 RF-1` y las aserciones de `apps/web/e2e/spec-09-pwa-offline-a11y.spec.ts`, deberán permanecer intactos los siguientes campos contractuales:

- `"name": "Upward English"` y `"short_name": "Upward English"` (decisión 146)
- `"lang": "es-CO"`
- `"start_url": "/inicio"`
- `"scope": "/"`
- `"display": "standalone"` (sin orientación fija, respetando accesibilidad)
- Mínimo 3 entradas en `"icons"` cubriendo `192x192` (`any`), `512x512` (`any`) y `512x512` (`maskable`).

Los campos a actualizar tras recibir los diseños son:
- `"background_color"` → color de fondo del *splash screen* acorde al nuevo ícono (por definir).
- `"theme_color"` → color de barra del sistema acorde a la marca (alineado con `layout.tsx`, eliminando el `#4f46e5` legado).

### 4.3 Metadatos de aplicación y viewport (`apps/web/src/app/layout.tsx`)

En `apps/web/src/app/layout.tsx` (líneas 32–54):
- Confirmar que `metadata.manifest` apunta a `'/manifest.webmanifest'`.
- Confirmar que `metadata.icons.apple` mantiene `{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }`.
- Sincronizar `viewport.themeColor` con el `theme_color` elegido en `manifest.webmanifest`.
- Si se modifica `apps/web/src/app/icon.svg` o `apps/web/public/favicon.ico`, verificar en el HTML renderizado por `vinext` cómo se emiten las etiquetas `<link rel="icon">` y `<link rel="apple-touch-icon">` para evitar enlaces rotos o duplicidades confusas entre `favicon.ico` e `icon.svg`.

### 4.4 Perímetro público, seguridad y cabeceras HTTP (`proxy.ts`, `csp.ts`, `_headers`)

- **`apps/web/src/proxy.ts`:** las líneas 66–77 y 110–118 ya permiten el paso directo (sin sesión ni redirección a `/login`) para `/manifest.webmanifest`, `/icons/*` y extensiones `.ico`, `.png` y `.svg`. No requiere cambios funcionales.
- **`apps/web/src/lib/csp.ts`:** ya declara `img-src 'self' data: blob: ...` y `manifest-src 'self'`. No requiere apertura de CSP.
- **`apps/web/public/_headers`:** actualmente declara políticas para `/_next/static/*` y `/sw.js` (validadas por `apps/web/test/service-worker-build.spec.ts`). Conviene conservar esas reglas intactas y evaluar si se agrega una directiva conservadora para `/manifest.webmanifest` (por ejemplo, `Cache-Control: public, max-age=3600, must-revalidate`) con el fin de evitar que proxies intermedios retengan el manifiesto anterior durante días.

### 4.5 Service Worker Serwist, precaché y actualización (`vite.config.ts`, `sw.ts`, `pwa-manager.ts`)

Este es el punto de integración más sensible de la PWA:

1. **Precaché automática por hash de contenido (`apps/web/vite.config.ts`):**
   - El plugin `@serwist/vite` usa `globPatterns: ["**/*.{js,css,ico,png,woff2,webmanifest}"]` sobre `dist/client`.
   - Al reemplazar los PNG y editar `manifest.webmanifest`, el build genera automáticamente **nuevas revisiones MD5/hash** dentro de `self.__SW_MANIFEST` en `dist/client/sw.js`.
2. **Consideración crítica sobre *cache-busting* (`?v=2`):**
   - Si se agregara `?v=2` en las URLs de `manifest.webmanifest` (p. ej. `/icons/icon-192.png?v=2`), el archivo real en `dist/client/icons/icon-192.png` se precachearía sin `?v=2`, por lo que la petición con `?v=2` no haría *match* exacto contra la precaché de Serwist y dependería de la regla `StaleWhileRevalidate` (`cacheName: "static-image-assets"` en `apps/web/src/sw.ts`) y del binding `ASSETS` en Cloudflare Workers.
   - Si se opta por usar `?v=2` en manifest/`layout.tsx` para acelerar el refresco en navegadores móviles, las rutas limpias (`/icons/icon-192.png`, `/icons/icon-512.png`, `/icons/icon-512-maskable.png`, `/icons/apple-touch-icon.png`) **deben seguir existiendo y respondiendo `200`** porque así lo exigen `apps/web/e2e/spec-09-pwa-offline-a11y.spec.ts` y `apps/web/test/proxy-routing.spec.ts`.
   - Como alternativa limpia y determinista, mantener las rutas sin query string deja que el precache de Serwist gestione la versión exacta sin duplicar entradas en `Cache Storage`.
3. **Ciclo de actualización en tablets (`apps/web/src/lib/pwa-manager.ts`, `apps/web/src/components/pwa-update-banner.tsx`):**
   - Como el contenido de `dist/client/sw.js` cambia, el navegador detectará el nuevo SW en estado `waiting`, mostrará `PwaUpdateBanner` (sin interrumpir intentos activos de alumnos, `SPEC-09 RF-7`) y tras `SKIP_WAITING` limpiará las cachés anteriores.
4. **Presupuestos obligatorios en CI:**
   - `dist/client/sw.js` debe mantenerse **estrictamente por debajo de `100 KiB`** (`QA-03`, `apps/web/test/service-worker-build.spec.ts`).
   - El paquete total del Worker en `scripts/check-worker-size.mjs` debe mantenerse **por debajo de `3 MiB` gzip** (Cloudflare Workers Free, decisión 149).
5. **Invariantes intactas (`G-C13`, `SPEC-09 RF-4`, `SPEC-02 RF-18`):**
   - No alterar las reglas `NetworkOnly` para `/api/`, URLs firmadas de R2, peticiones RSC ni navegación HTML, ni la limpieza de IndexedDB/caché al hacer logout en tablets compartidas.

### 4.6 Compuerta SDD y despliegue

- **Documentación SDD (`specs/SPEC-09-pwa-offline-a11y.md`):** revisar si corresponde añadir una fila menor en su registro de cambios al cerrar `Q-05` / actualizar colores del manifest.
- **Despliegue (`master` → `.github/workflows/ci.yml` job `staging-deploy`):** al promover a producción (`https://upwardenglish.app`), recordar el comportamiento real de cada sistema operativo:
  - **Chrome Android (WebAPK):** verifica actualizaciones del manifest aproximadamente cada 24–72 h tras abrir la app instalada y regenera el ícono en segundo plano.
  - **Safari iOS / iPadOS:** **no actualiza el ícono** de accesos directos ya añadidos a la pantalla de inicio; únicamente las nuevas instalaciones toman el ícono nuevo (los dispositivos ya instalados requieren eliminar el acceso directo y volver a agregarlo).

---

## 5. Fases paso a paso de ejecución (una vez recibidos los diseños)

1. **Fase 1 — Validación y optimización de assets:** comprobar dimensiones exactas, ausencia de transparencia en `apple-touch-icon.png` e `icon-512-maskable.png`, margen seguro `maskable` y optimizar peso de los PNG sin degradar nitidez.
2. **Fase 2 — Reemplazo en repositorio:** sustituir los archivos en `apps/web/public/icons/` (y opcionalmente `favicon.ico` y `apps/web/src/app/icon.svg`).
3. **Fase 3 — Sincronización de metadatos y colores:** actualizar `theme_color` y `background_color` en `apps/web/public/manifest.webmanifest` y `viewport.themeColor` en `apps/web/src/app/layout.tsx` (más ajuste de versión o `_headers` si se acuerda).
4. **Fase 4 — Compilación e inspección de artefactos:** ejecutar el build real de `@upward-english/web` e inspeccionar `apps/web/dist/client/sw.js` y `apps/web/dist/client/manifest.webmanifest` para verificar hashes nuevos y rutas válidas.
5. **Fase 5 — Pruebas automatizadas y validación en dispositivos reales:** ejecutar la batería completa de pruebas descrita en la sección 6 antes de promover a `master`.

---

## 6. Estrategia de pruebas y verificación de no regresión

La implementación no podrá considerarse cerrada sin verificar todas las compuertas siguientes y comprobar que el cambio gráfico no rompe precaché, seguridad ni flujos de la plataforma.

### 6.1 Verificación técnica de los archivos gráficos

```bash
file apps/web/public/icons/*.png apps/web/public/favicon.ico
ls -lh apps/web/public/icons/ apps/web/public/favicon.ico
```

Confirmar:
- `apple-touch-icon.png`: `180 x 180`, PNG válido, sin canal alfa transparente.
- `icon-192.png`: `192 x 192`, PNG válido.
- `icon-512.png`: `512 x 512`, PNG válido.
- `icon-512-maskable.png`: `512 x 512`, PNG válido, fondo sólido completo y logotipo centrado dentro de la zona segura.

### 6.2 Compuertas globales del monorepo y presupuesto de Worker

```bash
pnpm guardrails
pnpm lint
pnpm typecheck
pnpm check:e2e-quality
pnpm --filter @upward-english/web build
node scripts/check-worker-size.mjs
```

Confirmar:
- Cero errores en `check-guardrails.mjs` (en particular bloque B de Workers/vinext y bloque C de PWA Serwist).
- Presupuesto del Worker estrictamente `< 3 MiB` gzip.

### 6.3 Pruebas unitarias y de artefactos de build (`apps/web`)

```bash
pnpm --filter @upward-english/web test
```

Regresiones obligatorias que deben seguir pasando:
- `apps/web/test/service-worker-build.spec.ts`:
  - Existencia de `dist/client/sw.js` y tamaño `< 100 KiB` (`QA-03`).
  - Precaché válida con `/offline`, `manifest.webmanifest`, `favicon.ico` y `_next/static`.
  - Reglas `NetworkOnly` intactas para `/api/`, `r2.cloudflarestorage.com`, `X-Amz-*`, `_rsc` y `RSC`.
  - Reglas de `dist/client/_headers` intactas (`/_next/static/*` y `/sw.js`).
- `apps/web/test/proxy-routing.spec.ts`:
  - Acceso público sin redirección (`location` nulo) para `/manifest.webmanifest`, `/sw.js`, `/icons/icon-192.png`, `/icons/icon-512.png` y `/offline`.
  - Cabeceras de seguridad y CSP intactas.

**Pruebas nuevas recomendadas a añadir durante la implementación:**
1. Crear una prueba unitaria en `apps/web/test/` (p. ej. `pwa-manifest-icons.spec.ts`) que:
   - Parsee `apps/web/public/manifest.webmanifest` como JSON válido.
   - Verifique que `name`, `short_name`, `start_url`, `scope`, `display`, `theme_color` y `background_color` cumplan `SPEC-09 RF-1`.
   - Compruebe que cada `src` declarado en `icons` (limpiando query string si existiera) y `/icons/apple-touch-icon.png` existen en `apps/web/public/`.
   - Lea la cabecera PNG (`IHDR`) de cada ícono y verifique que sus dimensiones reales coinciden exactamente con el campo `sizes` (`192x192`, `512x512`, `180x180`).
2. Extender `apps/web/test/proxy-routing.spec.ts` para probar explícitamente acceso sin autenticación a `/icons/icon-512-maskable.png` y `/icons/apple-touch-icon.png`.

### 6.4 Pruebas E2E Playwright y accesibilidad

```bash
# Prueba focalizada de PWA y accesibilidad
pnpm test:e2e --project=mocked-ci -- apps/web/e2e/spec-09-pwa-offline-a11y.spec.ts

# Suite E2E completa para descartar regresiones transversales
pnpm test:e2e --project=mocked-ci
```

Validar especialmente en `spec-09-pwa-offline-a11y.spec.ts`:
- `RF-1`: `GET /manifest.webmanifest` (`200`), `GET /icons/icon-192.png`, `GET /icons/icon-512.png`, `GET /icons/icon-512-maskable.png` (`200` sin sesión) y `GET /sw.js` (`200`).
- Recomendación de ampliación en `RF-1`: validar también `GET /icons/apple-touch-icon.png` (`200`, `image/png`) y `GET /favicon.ico` (`200`).
- `RF-3`, `RF-7` y `RF-19`: fallback `/offline`, banner de actualización `PwaUpdateBanner` y cero violaciones `axe` en pantallas públicas, alumno (Kids/Teens) y docente.

### 6.5 Verificación manual en navegador y dispositivos reales

- **Chrome DevTools (*Application → Manifest*):** verificar cero advertencias o errores de instalabilidad, vista previa correcta de todos los tamaños y activar *«Show only the minimum safe area for maskable icons»* para comprobar que ningún borde del nuevo diseño queda cortado.
- **Simulador de máscaras ([maskable.app](https://maskable.app/)):** revisar visualmente `icon-512-maskable.png` bajo máscaras de círculo, *squircle*, cuadrado redondeado y gota.
- **Android (Chrome):** probar flujo real «Instalar aplicación» / «Agregar a la pantalla principal», verificar ícono en cajón de apps, *splash screen* de arranque, color de barra de estado y apertura en `/inicio` en modo `standalone`.
- **iOS / iPadOS (Safari):** probar *Compartir → Agregar a pantalla de inicio*, confirmar que no aparecen marcos negros ni bordes mal centrados, y validar el arranque `standalone`.
- **Prueba de actualización en dispositivo ya instalado:** verificar que una instalación previa recibe el `PwaUpdateBanner` sin interrumpir actividades en curso y recarga correctamente al aceptar.

---

## 7. Recomendaciones

1. **Alinear también `favicon.ico` e `icon.svg` si cambia la identidad del ícono:** si el nuevo ícono PWA representa un símbolo distinto a la brújula actual, actualizar `apps/web/public/favicon.ico` y `apps/web/src/app/icon.svg` evita que el alumno vea un símbolo en la pestaña del navegador y otro distinto en la pantalla de inicio de la tablet.
2. **Corregir el `theme_color` heredado (`#4f46e5`):** aunque la aplicación ya tiene estética cálida en `layout.tsx` (`#FFF9EC`), el manifiesto todavía conserva `#4f46e5`; este cambio es el momento ideal para unificarlo y mejorar el *splash screen* en Android.
3. **Evitar textos pequeños dentro del ícono:** en celulares y tablets el ícono se muestra entre 48 dp y 60 dp; un isotipo claro y con alto contraste sobre fondo sólido se distingue mucho mejor que incluir el texto «Upward English» en miniatura.
4. **Comprimir los PNG antes de subirlos:** como `@serwist/vite` precachea automáticamente `apps/web/public/icons/*.png` en el dispositivo de cada estudiante, mantener los cuatro archivos optimizados (sin pérdida visual apreciable) acelera la instalación inicial en redes escolares lentas.
5. **Valorar la propiedad `"id": "/"` en `manifest.webmanifest`:** añadir `"id": "/"` estabiliza la identidad de la app instalada en navegadores Chromium si en el futuro cambiara `start_url`, sin romper ninguna aserción de `SPEC-09 RF-1`.
6. **Comunicar la limitación de iOS al equipo docente tras desplegar:** al publicar el nuevo ícono en `https://upwardenglish.app`, recordar a la profesora que los estudiantes con iPhone o iPad que ya tenían el acceso directo guardado deberán eliminarlo y volverlo a agregar para visualizar el nuevo ícono en pantalla de inicio.
