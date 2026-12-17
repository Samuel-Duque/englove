# SPEC-14 — Experiencia audiovisual y multimedia de microjuegos

| Campo                | Valor                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado               | Implementada                                                                                                                                                                                                                            |
| Etapa                | 15 — Experiencia audiovisual y multimedia de microjuegos                                                                                                                                                                                |
| Tareas               | ENG-190, ENG-191, ENG-192, ENG-193, ENG-194, ENG-195                                                                                                                                                                                    |
| Referencias          | CONTEXT §2.4, §3, §6, §7.2–§7.3, §8, §10, §14 (decisiones 55, 64, 66, 67, 76, 101, 104–107, 111, 117, 130, 132, 133, 134, 135, 137, 140, 149, 150, 152, 153, 155), §16–§17 · architecture §3.3–§3.4, §4.3, §6.2–§6.5, §7.6, §8.1–§8.5, §10.2–§10.3, §13 · SPEC-03, SPEC-06, SPEC-09, SPEC-11, SPEC-12 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-16                                                                                                                                                                                                         |

## 1. Contexto y objetivo

Los cinco microjuegos autónomos de [SPEC-06](./SPEC-06-microjuegos.md) (`match`, `order_words`, `drag_drop`, `memory` y `timed_choice`) operan hoy sobre texto plano, transiciones CSS básicas y tonos monofónicos simples. Para estudiantes Kids (7–10 años) y Teens (11–14+ años) en tablets y teléfonos táctiles, añadir apoyo visual (iconos curados e imágenes docentes), animaciones fluidas, audio polifónico y un HUD vivo de progreso y racha mejora la comprensión y retención del vocabulario sin comprometer rendimiento ni accesibilidad.

Esta especificación materializa la decisión 155 (`QOL-02`, [CONTEXT §14 Ronda 23](../.agents/CONTEXT.md#ronda-23--2026-12-16-corrección-prop-s11-02-decisiones-pedagógicas-y-evolución-post-lanzamiento)) en dos bloques: (1) Motion (`motion/react` con `<LazyMotion features={domAnimation}>`), síntesis polifónica Web Audio API y HUD de progreso/combo con mascota zorro SVG reactiva en Kids y estética arcade limpia en Teens; y (2) iconos curados (`icon`) e imágenes docentes en Cloudflare R2 privado vía URL prefirmada (`imageUrl`), con retrocompatibilidad total y apego estricto a [CONTEXT §16](../.agents/CONTEXT.md#16-convenciones-para-agentes-que-trabajen-en-este-repositorio).

## 2. Alcance

- **Incluye:**
  - Catálogo `GAME_ICON_CATALOG`, esquemas Zod retrocompatibles en `packages/shared` (`icon`, `imageAssetId`, `imageUrl`) y modelo `ActivityMediaAsset` con migración Prisma Migrate (`ENG-190`).
  - Subida directa a R2 privado vía URL prefirmada (`upload-url` y `confirm` con `HEAD` y magic bytes), validación anti-IDOR al guardar/duplicar microjuegos, hidratación de `imageUrl` en lectura, purga nocturna en `MaintenanceService` e `img-src` en `csp.ts` (`ENG-191`).
  - Motion (`motion/react` + `<LazyMotion features={domAnimation} strict>` + `<MotionConfig reducedMotion="user">`) en microjuegos, `sound.ts` polifónico y estado inicial de sonido por segmento (`ENG-192`).
  - HUD unificado (`GameHud`: progreso y combo), mascota zorro SVG reactiva (`GameFoxMascot`) en Kids, estética arcade limpia en Teens y actualización de las 5 mecánicas y `ActivityPreviewModal` (`ENG-193`).
  - Controles multimedia en `GameEditor` (preservando UUIDs) y renderizado accesible de iconos/imágenes en las 5 mecánicas (`ENG-194`).
  - Pruebas integrales (PostgreSQL 18 + MinIO, Playwright + `axe` `wcag22aa`, `prefers-reduced-motion`, Worker `< 3 MB` gzip, guardrails) y cierre documental (`ENG-195`).
- **No incluye (y dónde se cubre):**
  - Motor **Phaser**, canvas 2D o muro/subida de fotos por estudiantes ([CONTEXT §2.4](../.agents/CONTEXT.md#24-explícitamente-fuera-del-piloto--decidido), Fase 2).
  - Imágenes en tipos distintos de `game` (`fill_blank`, `open_question`, `speaking`, `exam`): diferido a futura spec.
  - Librerías externas de audio (`Howler.js`, MP3/WAV), bucket R2 público (`G-B10`), o cambios en calificación, estrellas (`SPEC-06`, decisión 132) y ranking (`SPEC-11`, decisión 137).
  - Inicio de sesión con Google (`SPEC-13`).

## 3. Requisitos funcionales

**RF-1 — Esquemas Zod multimedia retrocompatibles y catálogo curado de iconos en `packages/shared`.** ENG-190; decisiones 66, 155(c); CONTEXT §16.

- **Dado** las cinco mecánicas de `GameMechanic` en `packages/shared/src/activities/game.ts`
  **Cuando** se valida la configuración de un microjuego nuevo o ya existente en producción
  **Entonces** `packages/shared` exporta un catálogo cerrado `GAME_ICON_CATALOG` (al menos 48 iconos pedagógicos agrupados por categoría con `key` en kebab-case, `label` en español y `category`) y admite de forma opcional `icon` (clave válida de `GAME_ICON_CATALOG`), `imageAssetId` (UUID v4) e `imageUrl` (cadena HTTPS/HTTP local de solo lectura) en los ítems elegibles: `left[]`/`right[]` de `match`, `objects[]`/`targets[]` de `drag_drop`, `cards[]` de `memory`, `questions[]` y `questions[].options[]` de `timed_choice`, y `sentences[]` de `order_words`; rechaza con error Zod que un mismo elemento declare simultáneamente `icon` e `imageAssetId`, mantiene `text` obligatorio (`min(1).max(200)`) en todos los ítems y valida sin cambios los JSON legados sin campos visuales.

**RF-2 — Modelo aditivo `ActivityMediaAsset` y migración Prisma Migrate.** ENG-190; decisiones 67, 80, 155(c); architecture §6.2–§6.5; CONTEXT §16.

- **Dado** el esquema Prisma de `apps/api/prisma/schema.prisma`
  **Cuando** se añade el modelo `ActivityMediaAsset` (`@@map("activity_media_assets")`) mediante una migración aditiva de Prisma Migrate
  **Entonces** el modelo declara `organization_id` obligatorio (`onDelete: Restrict`), `uploaded_by` hacia `User` (`onDelete: Restrict`), `activity_id` nullable hacia `Activity` (`onDelete: SetNull`), `key` único, `mime_type`, `size_bytes`, `width` nullable, `height` nullable, `status` (`MediaAssetStatus`, por defecto `pending_upload`), `deleted_at`, `created_at` y `updated_at` con reloj del servidor; no altera `MediaAsset` ni sus restricciones de audio; y `apps/api/test/schema.spec.ts` verifica exactamente 27 modelos (26 modelos de tenant con `organization_id` obligatorio + `Organization`) y `onDelete` explícito en toda relación.

**RF-3 — Subida directa de imágenes docentes a R2 por URL prefirmada y confirmación con `HEAD` y magic bytes.** ENG-191; decisiones 55, 64, 134, 155(c); architecture §7.6, §8.3; G-B10, G-B13.

- **Dado** una profesora autenticada (`Role.teacher`) que solicita `POST /api/v1/media/activity-images/upload-url` con `mimeType` en `image/png`, `image/jpeg` o `image/webp` y `sizeBytes` entre `1` y `2 097 152` bytes (`2 MiB`)
  **Cuando** el backend procesa la solicitud bajo `JwtAuthGuard`, `RolesGuard` y `TenantContext`
  **Entonces** crea un `ActivityMediaAsset` en `pending_upload` con clave `org/${organizationId}/activity-images/${id}.${ext}`, devuelve `201` con `{ assetId, uploadUrl, expiresInSeconds: 300, requiredHeaders }` (URL prefirmada `PutObjectCommand` directo a R2/MinIO con `ContentType` y `ContentLength` firmados) sin recibir el archivo en NestJS; rechaza `Role.student` con `403 FORBIDDEN`, cualquier MIME fuera de la lista (incluido `image/svg+xml`) con `400 VALIDATION_ERROR` y tamaños superiores a `2 MiB` con `413 IMAGE_FILE_TOO_LARGE`.
- **Dado** un `ActivityMediaAsset` en `pending_upload` de la misma organización tras completarse el `PUT` a R2
  **Cuando** la profesora invoca `POST /api/v1/media/activity-images/:id/confirm`
  **Entonces** el servidor verifica existencia y tamaño real `<= 2 MiB` mediante `HeadObjectCommand` en R2, lee los primeros `65 536` bytes del objeto para validar magic bytes reales de PNG/JPEG/WebP y extraer dimensiones (`width`, `height` en `[16..4096]`), transiciona el registro a `ready` y responde `200 { assetId, imageUrl, expiresInSeconds: 900, width, height }`; si el objeto no existe responde `409 MEDIA_NOT_AVAILABLE`, si excede `2 MiB` marca `pending_delete` y responde `413 IMAGE_FILE_TOO_LARGE`, si los magic bytes no coinciden con PNG/JPEG/WebP marca `pending_delete` y responde `422 INVALID_MEDIA_FORMAT`, y si el `id` pertenece a otra organización responde `404 MEDIA_NOT_FOUND`.

**RF-4 — Integridad multi-tenant al guardar/duplicar microjuegos, hidratación de `imageUrl` prefirmada y purga nocturna.** ENG-191; decisiones 55, 76, 155(c); CONTEXT §16; SPEC-03.

- **Dado** una petición docente `POST /api/v1/activities` o `PUT /api/v1/activities/:id` sobre `ActivityType.game` con uno o más `imageAssetId` en `config.settings`
  **Cuando** `ActivitiesService` persiste el `GameDetail`
  **Entonces** descarta cualquier `imageUrl` enviada por el cliente (nunca guarda URLs en `GameDetail.config`), exige máximo `50` imágenes distintas por actividad, valida que cada `imageAssetId` exista en `ActivityMediaAsset` con `organization_id = currentUser.organizationId`, `status = 'ready'` y `activity_id` nulo o igual al de la actividad editada (de lo contrario responde `422 INVALID_MEDIA_REFERENCE`), asocia `activity_id` en la misma transacción y marca como `pending_delete` las imágenes previas de esa actividad que dejaron de referenciarse; al duplicar (`POST /api/v1/activities/:id/duplicate`), clona cada imagen en R2 con `CopyObjectCommand` hacia un nuevo `ActivityMediaAsset` del clon para que editar o archivar una copia nunca rompa la otra.
- **Dado** una consulta de lectura `GET /api/v1/activities/:id` (`teacher`), `POST /api/v1/activities/:id/attempts` o `GET /api/v1/attempts/:id` (`student`) sobre un microjuego con `imageAssetId`
  **Cuando** el servidor serializa la respuesta
  **Entonces** resuelve los `ActivityMediaAsset` (`organization_id`, `status = 'ready'`) en una sola consulta en lote, firma URLs `GetObjectCommand` con expiración de `3600 s` e inyecta `imageUrl` junto a `imageAssetId` sin exponer claves internas de R2 ni fallar con `500` si un objeto falta; y el job nocturno de `MaintenanceService` (registrado en `ScheduledJobRun`) borra de R2 y marca `deleted` todo `ActivityMediaAsset` en `pending_delete` o en `pending_upload` con antigüedad mayor a `pending_upload_ttl_days` (`7` días).

**RF-5 — Autorización de Cloudflare R2 en `img-src` de CSP y exclusión de R2 en Service Worker.** ENG-191; decisiones 117, 135, 155(c); SPEC-09 RF-1.

- **Dado** la función `buildContentSecurityPolicy(appEnv)` en `apps/web/src/lib/csp.ts` y el Service Worker en `apps/web/src/sw.ts`
  **Cuando** se generan las cabeceras de respuesta HTTP en `production`, `staging` y `local`
  **Entonces** `img-src` incluye `https://*.r2.cloudflarestorage.com` (además de `'self' data: blob:` y `http://localhost:9000 http://127.0.0.1:9000` únicamente en `local`), sin abrir `script-src`, `frame-ancestors`, `object-src`, `form-action` ni añadir orígenes arbitrarios; y `apps/web/src/sw.ts` continúa excluyendo toda petición hacia `r2.cloudflarestorage.com` de Cache Storage.

**RF-6 — Animaciones con `motion/react` (`<LazyMotion features={domAnimation}>`) y respeto a `prefers-reduced-motion`.** ENG-192; decisiones 105, 133, 149, 155(a); SPEC-06 RF-10.

- **Dado** el paquete `motion` (Framer Motion) instalado en `apps/web` y el árbol de componentes de `GameRenderer` y los 5 microjuegos
  **Cuando** un estudiante o docente en vista previa abre un microjuego
  **Entonces** `GameRenderer` envuelve la ejecución en `<LazyMotion features={domAnimation} strict>` y `<MotionConfig reducedMotion="user">`, usa únicamente primitivos `m.*` (`motion/react-m` o `m` de `motion/react`) y `AnimatePresence` con springs y variantes (sin requerir `domMax` ni la prop `layout`, cuidando el presupuesto de Workers Free) cargados de forma diferida fuera de las rutas públicas y del panel docente sin vista previa, anima únicamente propiedades ligeras (`transform` y `opacity`) sin bloquear clics ni alterar los temporizadores de `900 ms` (`memory`) y `800 ms` (`timed_choice`), y al activarse `prefers-reduced-motion: reduce` elimina desplazamientos, rebotes y giros 3D sustituyéndolos por transiciones estáticas o de opacidad `<= 150 ms`.

**RF-7 — Motor de sonido polifónico en `sound.ts` y control en cabecera por segmento.** ENG-192; decisiones 107, 155(b); SPEC-06 RF-9.

- **Dado** un estudiante o docente en vista previa ejecutando cualquiera de las 5 mecánicas
  **Cuando** ocurre una interacción o evento de juego (`select`, `flip`, `hit`, `combo`, `miss`, `tick`, `timeout`, `complete`)
  **Entonces** `apps/web/src/lib/sound.ts` sintetiza cada efecto exclusivamente con Web Audio API nativo (acordes polifónicos con envolvente ADSR, ganancia maestra acotada anti-clipping y escalado tonal progresivo en `combo` según la racha hasta 8 pasos, sin archivos de audio ni dependencias externas); el interruptor de sonido en cabecera (`>= 48 × 48 px`, `aria-pressed`) inicia en `soundEnabled = true` para `kids` y en `soundEnabled = false` para `teens` (permitiendo alternarlo en 1 clic/toque en cualquier momento); y si `soundEnabled = false` o el navegador carece o bloquea `AudioContext`, el microjuego continúa con cero excepciones no capturadas.

**RF-8 — HUD unificado de progreso, combo en vivo, mascota zorro SVG reactiva (Kids) y estética arcade limpia (Teens).** ENG-193; decisiones 133, 155(d); CONTEXT §8.

- **Dado** un microjuego en curso dentro de `GameRenderer`
  **Cuando** el estudiante avanza en la partida en tema `kids` o `teens`
  **Entonces** se muestra un HUD superior compacto (`GameHud`) con barra de progreso accesible (`role="progressbar"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`) actualizada en vivo para las 5 mecánicas y un indicador de racha/combo en vivo (`Racha ×N`, visible desde `×2` y reiniciado limpiamente a `0` tras un fallo o timeout) en `memory` y `timed_choice` (sin filtrar la clave de respuestas antes de finalizar en `match`, `order_words` ni `drag_drop`); en tema `kids` acompaña la mascota zorro SVG inline (`GameFoxMascot`, `aria-hidden="true"`) con 5 estados reactivos (`idle`, `thinking`, `happy`, `celebrating`, `encouraging`) y micro-mensaje breve en español; en tema `teens` se omite la mascota y se aplica la estética arcade limpia de alto contraste con cifras `tabular-nums`.

**RF-9 — Integración audiovisual y multimedia en las 5 mecánicas y vista previa docente.** ENG-192, ENG-193, ENG-194; decisiones 105, 106, 155(a,c,d); SPEC-06 RF-1 a RF-6.

- **Dado** cualquier microjuego de las 5 mecánicas (`match`, `order_words`, `drag_drop`, `memory`, `timed_choice`) con o sin `icon`/`imageUrl`
  **Cuando** se renderiza en `/actividad/[attemptId]` o en `ActivityPreviewModal` (`previewMode = true`)
  **Entonces** (a) cada ítem con `icon` muestra su ilustración SVG local curada junto al `text` legible; (b) cada ítem con `imageUrl` muestra la imagen con relación de aspecto contenida (`object-contain`), carga perezosa segura y degradación limpia al `text` si la imagen falla al cargar (`onError`), sin provocar saltos de layout (`CLS <= 0,10`); (c) `match` y `drag_drop` conservan intacta la serie de interacción híbrida (`@atlaskit/pragmatic-drag-and-drop` + toque en dos pasos + teclado, decisión 105), `timed_choice` conserva el reinicio completo al recargar (decisión 106) y agrega pulso discreto + sonido `tick` en los últimos `5 s`, y `memory` incorpora volteo suave de tarjetas con alternativa accesible sin giro en `prefers-reduced-motion`; (d) en `previewMode = true`, la profesora puede alternar `Kids` / `Teens` y silenciar/activar sonido probando la experiencia completa con `0` llamadas a `/api/v1/attempts`; y (e) ningún archivo bajo `apps/web/src/components/activities/` importa `lib/api` ni `@tanstack/react-query` (regla ESLint de SPEC-06 RF-1 intacta).

**RF-10 — Selector de iconos curados y carga de imágenes propias en `GameEditor` preservando UUIDs.** ENG-194; decisiones 140, 155(c); SPEC-03.

- **Dado** la profesora creando o editando una actividad `ActivityType.game` en `/actividades/nueva` o `/actividades/[id]`
  **Cuando** configura un elemento elegible en cualquiera de las 5 mecánicas dentro de `GameEditor`
  **Entonces** dispone de un control opcional de apoyo visual con tres modos (`Solo texto`, `Icono`, `Imagen`): en modo `Icono` puede buscar/filtrar por categoría en `GAME_ICON_CATALOG` y seleccionar un icono; en modo `Imagen` puede elegir un archivo PNG/JPEG/WebP (`<= 2 MiB`, rechazando en cliente formatos inválidos o exceso de tamaño con mensaje en español antes de llamar a la API), opcionalmente redimensionado/re-codificado en cliente a máximo `800 × 800 px` para eliminar EXIF y reducir peso, subirlo vía `upload-url` → `PUT` a R2 → `confirm`, ver su miniatura y quitarlo; y al editar y guardar el microjuego se preservan estrictamente todos los UUIDs de ítems existentes y las referencias `icon`/`imageAssetId` intactas.

**RF-11 — Presupuesto de bundle, accesibilidad WCAG 2.2 AA, privacidad, guardrails y cierre documental.** ENG-195; decisiones 133, 149, 150, 155; CONTEXT §16; SPEC-09.

- **Dado** la implementación completa de los bloques A y B de Etapa 15
  **Cuando** se ejecutan las compuertas de calidad del monorepo (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Playwright + `axe` y `check-guardrails.mjs --all`)
  **Entonces** el bundle de Cloudflare Worker comprimido se mantiene estrictamente `< 3 MB` gzip (presupuesto objetivo `<= 1.2 MB` gzip); las rutas de las 5 mecánicas en Kids y Teens y el editor docente `GameEditor` pasan `axe` con preset `wcag22aa` y `0` violaciones (objetivos táctiles `>= 48 × 48 px`, contraste AA y navegación completa por teclado); `check-guardrails.mjs` arroja `0` errores; ningún log ni reporte de Sentry contiene URLs prefirmadas con firma/query de R2 ni PII; y se actualizan `planning/manual-profesora.md`, `planning/architecture-overview.md` (§6, §7.6, §13) y `.agents/skills/upward-english-kids-ux/SKILL.md` (con sus copias en `.claude/skills/` y `.kiro/skills/`) para reflejar la decisión 155.

## 4. Reglas de negocio

1. **Integridad pedagógica y no filtración de clave antes de entregar (SPEC-06 y decisión 155):**
   - En `memory` y `timed_choice`, cada jugada tiene resultado inmediato observable; por ello emiten `hit`/`combo`/`miss` y actualizan el contador de combo en vivo (`Racha ×N`) y la reacción `happy`/`celebrating`/`encouraging` de `GameFoxMascot`.
   - En `match`, `order_words` y `drag_drop`, el estudiante puede revisar y cambiar sus elecciones antes de pulsar «Finalizar»; durante la composición el sonido es neutro (`select`), el HUD refleja únicamente progreso de avance y la mascota usa estados `idle`/`thinking`/`happy` al completar pasos, **sin revelar qué pareja, ficha o clasificación es correcta antes de la entrega**.
2. **Scoring, estrellas y ranking sin cambios (decisiones 24, 101, 104, 132 y 137):** el combo en vivo, la barra de progreso, los iconos y las imágenes no modifican `ScoringService`, la escala `0.0–5.0`, los tramos de `0–3` estrellas ni el cálculo de `gamePoints` del ranking docente. Ningún DTO acepta `score`, `combo` ni timestamps del cliente.
3. **Exclusión mutua de recurso visual por ítem y texto obligatorio:** cada elemento elegible puede tener `ninguno`, un `icon` de `GAME_ICON_CATALOG` o un `imageAssetId` de `ActivityMediaAsset`, nunca ambos a la vez. El campo `text` sigue siendo obligatorio en todos los ítems para garantizar lectores de pantalla, scoring determinista (`order_words`), `CorrectionFeedback` legible (`SPEC-12`) y degradación limpia sin conexión o ante fallo de imagen.
4. **Límites de imágenes docentes en Cloudflare R2 (decisiones 55 y 149):**
   - Formatos permitidos: `image/png`, `image/jpeg`, `image/webp` (validados por MIME en `upload-url` y por magic bytes reales en `confirm`). `image/svg+xml` queda prohibido para subidas docentes por riesgo XSS.
   - Tamaño máximo por archivo: `2 MiB` (`2 097 152` bytes), con compresión/redimensionado en cliente a máximo `800 × 800 px` antes del `PUT` para eliminar metadatos EXIF y optimizar tablets con red lenta y la cuota de `10 GB` de R2 Free.
   - Tope por actividad: máximo `50` imágenes distintas (`imageAssetId`) por actividad `game`.
   - Expiración de firmas R2: `300 s` (`5 min`) para `PutObjectCommand` (subida) y `3600 s` (`60 min`) para `GetObjectCommand` en lectura de actividad/intento (`900 s` en respuesta inmediata de `confirm`).
5. **Propiedad y ciclo de vida de `ActivityMediaAsset`:**
   - Una imagen confirmada (`ready`) con `activity_id = null` solo puede vincularse a una actividad de la misma `organization_id`. Una vez asociada a una actividad `A`, no puede referenciarse desde otra actividad `B` sin duplicación en servidor (`CopyObjectCommand`), evitando eliminaciones cruzadas.
   - Al quitar una imagen de una actividad en `PUT /activities/:id`, el registro pasa a `pending_delete`. El job nocturno en `MaintenanceService` elimina el objeto de R2 y actualiza a `deleted` + `deleted_at = now()`, igual que para `pending_upload` abandonados con más de `pending_upload_ttl_days` (`7` días).
6. **Presupuesto de animaciones y audio (decisiones 107, 133 y 155):**
   - Motion (Framer Motion vía `motion/react`) se consume mediante `<LazyMotion features={domAnimation} strict>` y `m.*` dentro del ámbito de microjuegos, sin cargar el bundle completo `domMax`.
   - `soundEnabled` arranca en `true` en `kids` y en `false` en `teens`; el cambio del usuario durante la partida vive en estado de sesión de la vista (sin persistir en almacenamiento web del navegador ni añadir columnas a `Student`).

```mermaid
stateDiagram-v2
  [*] --> pending_upload: POST /media/activity-images/upload-url
  pending_upload --> ready: POST /media/activity-images/:id/confirm (HEAD + magic bytes OK)
  pending_upload --> pending_delete: Formato/tamaño inválido en confirm
  pending_upload --> deleted: Job nocturno > pending_upload_ttl_days
  ready --> pending_delete: Imagen quitada al guardar PUT /activities/:id
  pending_delete --> deleted: Job nocturno borra objeto en R2
```

## 5. Contrato de API

Todos los endpoints operan bajo `/api/v1` con `JwtAuthGuard`, `RolesGuard`, `TenantContext`, `@UseInterceptors(NoCacheInterceptor)` y `ValidationPipe({ whitelist: true, transform: true })`. Ningún DTO recibe `organization_id`, `score` ni timestamps del cliente.

### 5.1 Endpoints nuevos de imágenes docentes (`MediaController`)

| Método y ruta | Roles | Entrada | Respuesta de éxito | Errores (`code`) |
| --- | --- | --- | --- | --- |
| `POST /api/v1/media/activity-images/upload-url` | `teacher` | `{ mimeType: 'image/png' \| 'image/jpeg' \| 'image/webp', sizeBytes: int (1..2097152), activityId?: uuid }` (rate limit: `60 / min` por usuario dentro de cubeta autenticada `120 / min`) | `201 { assetId: uuid, uploadUrl: string, expiresInSeconds: 300, requiredHeaders: { 'Content-Type': string } }` | `400 VALIDATION_ERROR`, `401 AUTH_UNAUTHORIZED`, `403 FORBIDDEN`, `404 ACTIVITY_NOT_FOUND`, `413 IMAGE_FILE_TOO_LARGE`, `429 RATE_LIMITED` |
| `POST /api/v1/media/activity-images/:id/confirm` | `teacher` | Param `id` (UUID v4), sin cuerpo obligatorio | `200 { assetId: uuid, imageUrl: string, expiresInSeconds: 900, width: number \| null, height: number \| null }` | `400 VALIDATION_ERROR`, `401 AUTH_UNAUTHORIZED`, `403 FORBIDDEN`, `404 MEDIA_NOT_FOUND`, `409 MEDIA_NOT_AVAILABLE`, `413 IMAGE_FILE_TOO_LARGE`, `422 INVALID_MEDIA_FORMAT`, `429 RATE_LIMITED` |

### 5.2 Endpoints existentes ampliados (retrocompatibles)

- `POST /api/v1/activities` y `PUT /api/v1/activities/:id` (`teacher`): aceptan `icon` e `imageAssetId` opcionales dentro de `config.settings` según los esquemas Zod de `packages/shared/src/activities/game.ts`; descartan cualquier `imageUrl` recibida; validan propiedad en `ActivityMediaAsset` (`422 INVALID_MEDIA_REFERENCE` si un `imageAssetId` no existe en el tenant, no está `ready`, pertenece a otra actividad o supera el tope de `50` imágenes).
- `POST /api/v1/activities/:id/duplicate` (`teacher`): clona en R2 los `ActivityMediaAsset` referenciados por la actividad origen creando nuevos `ActivityMediaAsset` (`ready`) vinculados al clon y actualizando sus `imageAssetId` en el nuevo `GameDetail.config`.
- `GET /api/v1/activities/:id` (`teacher`), `POST /api/v1/activities/:id/attempts` (`student`) y `GET /api/v1/attempts/:id` (`student`): hidratan dinámicamente `imageUrl` (URL prefirmada `GetObjectCommand`, `3600 s`) en cada ítem que posea `imageAssetId` `ready` del mismo tenant, sin modificar la forma base de `ActivityEditor` ni `RuntimeView`.

**Códigos de error nuevos (a añadir al catálogo de `architecture §13`):**

| `code` | HTTP | Condición |
| --- | --- | --- |
| `IMAGE_FILE_TOO_LARGE` | `413` | La imagen docente supera `2 MiB` (`2 097 152` bytes) en solicitud o en verificación `HEAD` |
| `INVALID_MEDIA_FORMAT` | `422` | Los magic bytes reales en R2 no corresponden a PNG, JPEG o WebP válidos o sus dimensiones están fuera de `[16..4096]` |
| `INVALID_MEDIA_REFERENCE` | `422` | Algún `imageAssetId` del microjuego no existe en la organización, no está `ready`, pertenece a otra actividad o excede `50` imágenes |

Se reutilizan `VALIDATION_ERROR`, `AUTH_UNAUTHORIZED`, `FORBIDDEN`, `ACTIVITY_NOT_FOUND`, `MEDIA_NOT_FOUND`, `MEDIA_NOT_AVAILABLE` y `RATE_LIMITED`.

**Contratos compartidos (`packages/shared`):**
- `packages/shared/src/activities/game-icons.ts`: catálogo `GAME_ICON_CATALOG`, tipo `GameIconKey` y esquema `GameIconKeySchema`.
- `packages/shared/src/activities/game.ts`: campos opcionales `icon`, `imageAssetId`, `imageUrl` con validación de exclusión mutua `icon`/`imageAssetId`.
- `packages/shared/src/api/media.ts` (o `activities.ts`): esquemas Zod `ActivityImageUploadUrlRequestSchema`, `ActivityImageUploadUrlResponseSchema` y `ActivityImageConfirmResponseSchema`.

## 6. Modelo de datos

Cambio aditivo mediante una nueva migración de Prisma Migrate (sin modificar migraciones existentes ni `MediaAsset`) sobre [schema.prisma](../apps/api/prisma/schema.prisma), alineado con `architecture §6.2–§6.5` y decisión 67:

- **Modelo nuevo `ActivityMediaAsset` (`@@map("activity_media_assets")`):**
  - `id String @id @default(uuid()) @db.Uuid`
  - `organization_id String @db.Uuid`
  - `uploaded_by String @db.Uuid @map("uploaded_by")`
  - `activity_id String? @db.Uuid @map("activity_id")`
  - `key String @unique`
  - `mime_type String @map("mime_type")`
  - `size_bytes BigInt @map("size_bytes")`
  - `width Int?`
  - `height Int?`
  - `status MediaAssetStatus @default(pending_upload)` (reutiliza el enum existente `MediaAssetStatus`)
  - `deleted_at DateTime? @db.Timestamptz @map("deleted_at")`
  - `created_at DateTime @default(now()) @db.Timestamptz`
  - `updated_at DateTime @updatedAt @db.Timestamptz`
  - Relaciones con `onDelete` explícito:
    - `organization Organization @relation(fields: [organization_id], references: [id], onDelete: Restrict)`
    - `uploader User @relation("ActivityMediaUploader", fields: [uploaded_by], references: [id], onDelete: Restrict)`
    - `activity Activity? @relation(fields: [activity_id], references: [id], onDelete: SetNull)`
  - Índices:
    - `@@index([organization_id, activity_id])`
    - `@@index([organization_id, status, created_at])`
    - `@@index([uploaded_by])`
- **Modelos relacionados actualizados:** `Organization`, `User` y `Activity` añaden la relación inversa `activity_media_assets ActivityMediaAsset[]`.
- **`GameDetail.config` (JSON):** almacena únicamente `icon?: GameIconKey` o `imageAssetId?: string` dentro de los ítems de `settings`; jamás persiste `imageUrl` firmada.
- **`apps/api/test/schema.spec.ts`:** actualiza el conteo total de 26 a 27 modelos (26 modelos de tenant con `organization_id` obligatorio + `Organization`).

## 7. Interfaz

| Ruta / Componente | Perfil | Cambios de UI, estados y navegación |
| --- | --- | --- |
| `/actividad/[attemptId]` (`actividad-runner.tsx`, `GameRenderer`, `GameHud`, 5 mecánicas) | Estudiante (`kids` / `teens`) | Se conserva la navegación de SPEC-06 (`<= 3` clics desde `/inicio` vía `/juegos`). Cabecera con interruptor de sonido accesible (`>= 48 × 48 px`, activo por defecto en `kids`, silenciado por defecto en `teens`). HUD superior con barra de progreso en vivo (`role="progressbar"`), indicador de combo (`Racha ×N`) en `memory`/`timed_choice`, mascota zorro SVG reactiva (`GameFoxMascot`) en `kids` y estilo arcade limpio con `tabular-nums` en `teens`. Cada tarjeta/ítem renderiza opcionalmente su icono ilustrado o su imagen propia (`object-contain`, caja reservada para evitar CLS, fallback a texto si `onError`). Estados: cargando (skeleton reservado sin salto), error de imagen (muestra texto + marcador discreto sin romper la jugada), éxito/celebración (animación + confeti respetando `prefers-reduced-motion`). |
| `/actividades/nueva` y `/actividades/[id]` (`GameEditor` y `ActivityPreviewModal`) | Profesora (`teacher`) | En cada elemento elegible de las 5 mecánicas se agrega un selector compacto de apoyo visual (`Solo texto` / `Icono` / `Imagen`): popover o panel buscable del catálogo curado en español para `Icono`, y cargador de imagen con vista previa miniatura, estado «Subiendo imagen…», botón «Quitar imagen» y mensajes claros de error para `Imagen`. En `ActivityPreviewModal` (`previewMode = true`), selector `Kids` / `Teens` y botón de sonido para probar HUD, animaciones, audio y multimedia sin llamadas a `/api/v1/attempts`. |

- **Diferencias Kids vs. Teens (CONTEXT §8 y decisión 155(d)):**
  - **Kids (7–10 años):** paleta cálida exploradora, `GameFoxMascot` reactiva (`idle`, `thinking`, `happy`, `celebrating`, `encouraging`), sonido inicial activado, micro-mensajes alentadores («¡Genial!», «¡Sigue así!», «¡Casi! Intenta otra vez»), objetivos táctiles amplios (`>= 48 × 48 px`).
  - **Teens (11–14+ años):** estética arcade limpia de alto contraste sin mascota, barra de progreso estilizada, contador `Racha ×N` en `tabular-nums`, sonido inicial silenciado activable en 1 toque.
- **Textos clave en español de Colombia:**
  - Controles del editor: «Apoyo visual (opcional)», «Solo texto», «Icono», «Imagen», «Buscar icono…», «Subir imagen (PNG, JPG o WebP, máx. 2 MB)», «Subiendo imagen…», «Quitar imagen».
  - Errores visibles en el editor (sin detalles técnicos):
    - `IMAGE_FILE_TOO_LARGE` → «La imagen supera el límite de 2 MB. Elige una más liviana.»
    - `INVALID_MEDIA_FORMAT` → «Solo se permiten imágenes PNG, JPG o WebP válidas.»
    - `INVALID_MEDIA_REFERENCE` → «Una de las imágenes del juego no pudo verificarse. Vuelve a subirla antes de guardar.»
    - `MEDIA_NOT_AVAILABLE` → «La imagen no terminó de subirse. Intenta subirla de nuevo.»
  - HUD estudiante: «Progreso», «Racha ×2» (y sucesivos), «Sonido sí» / «Sonido no» (Kids), «Sonido: Activado» / «Sonido: Silenciado» (Teens).
- **Accesibilidad (WCAG 2.2 AA, decisión 133):** objetivos táctiles `>= 48 × 48 px`, contraste AA (`>= 4.5:1` texto, `>= 3:1` controles/barra), foco visible, `aria-hidden="true"` en iconos decorativos y mascota, `alt=""` cuando la imagen acompaña al `text` visible para no duplicar lectura en lectores de pantalla, anuncios `aria-live="polite"` acotados sin verbosidad excesiva, soporte completo de teclado en el selector de iconos y en las 5 mecánicas, y cumplimiento estricto de `prefers-reduced-motion: reduce`.

## 8. Seguridad y privacidad

- **Autorización y multi-tenant (`architecture §4.3`, `CONTEXT §16`):** `POST /media/activity-images/upload-url` y `POST /media/activity-images/:id/confirm` exigen `JwtAuthGuard` + `RolesGuard(Role.teacher)` + `TenantContext`. Toda consulta y mutación sobre `ActivityMediaAsset` filtra explícitamente por `organization_id` del JWT (prohibido `findUnique` por `id` sin `organization_id`). Al guardar una actividad, el backend verifica que ningún `imageAssetId` pertenezca a otra organización ni a otra actividad (anti-IDOR).
- **Bucket privado de Cloudflare R2 (`G-B10`, `G-B13`, decisión 55):** las imágenes suben directamente desde el navegador docente a R2 mediante URL prefirmada `PutObjectCommand` (`300 s`), nunca a través de NestJS (`multer`/`FileInterceptor` prohibidos) ni con ACL público. En `confirm`, el servidor ejecuta `HEAD` y valida magic bytes reales descargando solo los primeros `65 536` bytes (corte de stream estricto para proteger los `512 MB` de Render Free), rechazando SVG, HTML o binarios disfrazados.
- **CSP y protección XSS (`apps/web/src/lib/csp.ts`, `CONTEXT §16`):** solo se añade `https://*.r2.cloudflarestorage.com` a `img-src`; no se permiten `image/svg+xml` subidos por usuarios ni `dangerouslySetInnerHTML`, ni URLs externas arbitrarias en `imageUrl` (toda `imageUrl` la genera el servidor firmando una clave verificada en `ActivityMediaAsset`).
- **Privacidad y observabilidad (`architecture §8.5`, `CONTEXT §10`):** los microjuegos no almacenan fotos ni PII de menores; las imágenes docentes corresponden a material pedagógico y se comprimen/limpian de EXIF en cliente. Ningún log ni evento de Sentry registra `uploadUrl`, `imageUrl` (contienen firma prefirmada de R2 en query string), nombres de archivo locales ni datos personales; solo `assetId`, `activityId`, `organizationId` y `code`.
- **Tablets compartidas (`SPEC-09`, decisión 122):** las URLs prefirmadas de imágenes viven solo en memoria de TanStack Query y nunca se persisten en almacenamiento web del navegador, IndexedDB ni Cache Storage del Service Worker (`apps/web/src/sw.ts` excluye `r2.cloudflarestorage.com`); al cerrar sesión se limpian con `queryClient.clear()`.
- **Mapa de controles (`architecture §8.1`):** extiende las filas de archivos en R2 privado con URL firmada, validación DTO + Zod, RBAC/tenant, rate limiting y errores sin detalles técnicos.

## 9. Pruebas

Plan de verificación automatizada (cada prueba nombrada con prefijo `SPEC-14 RF-n:`):

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria (`packages/shared`) | `SPEC-14 RF-1: esquemas Zod de las 5 mecánicas aceptan icon o imageAssetId opcionales, rechazan ambos a la vez, validan GAME_ICON_CATALOG y conservan compatibilidad con JSON legados` |
| RF-2 | Unitaria / Integración API | `SPEC-14 RF-2: schema.spec.ts verifica 27 modelos con organization_id y onDelete explícito y migración Prisma Migrate crea activity_media_assets sin alterar media_assets` |
| RF-3 | Integración API (PostgreSQL 18 + MinIO real) | `SPEC-14 RF-3: upload-url y confirm validan rol teacher, tamaño <= 2 MiB, HEAD y magic bytes PNG/JPEG/WebP, rechazan SVG/disfrazados y aíslan por organization_id` |
| RF-4 | Integración API (PostgreSQL 18 + MinIO real) | `SPEC-14 RF-4: guardar/duplicar microjuegos valida propiedad de imageAssetId, descarta imageUrl entrante, hidrata URL prefirmada en lectura y MaintenanceService purga pending_delete y pending_upload vencidos` |
| RF-5 | Unitaria Web | `SPEC-14 RF-5: buildContentSecurityPolicy autoriza https://*.r2.cloudflarestorage.com en img-src sin relajar script-src/frame-ancestors y sw.ts excluye R2 de Cache Storage` |
| RF-6 | Unitaria Web + Playwright | `SPEC-14 RF-6: GameRenderer envuelve en LazyMotion(domAnimation, strict) y MotionConfig(reducedMotion="user"), anima las 5 mecánicas sin alterar timers 900 ms / 800 ms y degrada con prefers-reduced-motion` |
| RF-7 | Unitaria Web | `SPEC-14 RF-7: sound.ts sintetiza eventos polifónicos (incluyendo escalado de combo), degrada sin errores sin AudioContext y actividad-runner inicializa soundEnabled=true en kids y false en teens` |
| RF-8 | Unitaria Web + Playwright | `SPEC-14 RF-8: GameHud actualiza barra de progreso en las 5 mecánicas, muestra combo en vivo en memory/timed_choice sin filtrar claves en match/order_words/drag_drop, renderiza GameFoxMascot en kids y HUD arcade limpio en teens` |
| RF-9 | Unitaria Web + Playwright + Lint | `SPEC-14 RF-9: las 5 mecánicas y ActivityPreviewModal renderizan icon e imageUrl con fallback onError, preservan interacción híbrida/reinicio timed_choice y respetan regla ESLint de frontera en components/activities/` |
| RF-10 | Unitaria Web + Playwright | `SPEC-14 RF-10: GameEditor permite elegir icono curado o subir/quitar imagen R2, rechaza archivos inválidos en cliente y preserva UUIDs existentes al guardar` |
| RF-11 | Build + Playwright Axe + Guardrails | `SPEC-14 RF-11: Worker build < 3 MB gzip, axe wcag22aa con 0 violaciones en las 5 mecánicas (kids/teens) y GameEditor, check-guardrails.mjs 0 errores, sin URLs firmadas en logs y docs/skills sincronizados` |

**Validación manual en dispositivo real:** probar en tablet o teléfono Android/iOS táctil una partida por mecánica (Kids con sonido + mascota zorro e imágenes/iconos, y Teens con HUD arcade + activación manual de sonido), verificando fluidez a 60 fps, ausencia de recortes o saltos de layout (`CLS <= 0,10`), y subida de imagen desde computador en `GameEditor`.

## 10. Fuera de alcance y decisiones diferidas

- **Motor Phaser / canvas 2D e imágenes subidas por estudiantes o muro de fotos:** excluidos del piloto ([CONTEXT §2.4](../.agents/CONTEXT.md#24-explícitamente-fuera-del-piloto--decidido), decisión 5; Fase 2).
- **Imágenes en otros tipos de actividad (`fill_blank`, `exam`, `open_question`, `speaking`) y biblioteca compartida entre actividades:** diferidos; en esta etapa cada actividad posee sus propias filas en `ActivityMediaAsset` (clonadas en R2 al duplicar).
- **Efectos de sonido `MP3`/`WAV` personalizados:** excluidos por decisión 155(b); todo audio de juego usa Web Audio API nativo.
- **Cambios en calificación, estrellas o ranking docente:** fuera de alcance ([SPEC-06](./SPEC-06-microjuegos.md), [SPEC-11](./SPEC-11-calidad-y-correcciones.md), decisiones 132 y 137).

## 11. Preguntas abiertas

**Ninguna pregunta funcional bloqueante.** La decisión 155 ([CONTEXT §14 Ronda 23](../.agents/CONTEXT.md#ronda-23--2026-12-16-corrección-prop-s11-02-decisiones-pedagógicas-y-evolución-post-lanzamiento)) cierra el alcance de producto y técnico, y no hay pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md#15-pendientes-abiertos).

**Concreciones técnicas confirmadas por el líder al aprobar la spec (2026-12-16):**

| Tema | Concreción adoptada en esta spec | Motivo |
| --- | --- | --- |
| Paquete y features de animación | Paquete oficial `motion` (`motion/react` + `<LazyMotion features={domAnimation} strict>`), usando `AnimatePresence` y springs en lugar de la prop `layout` | Mantiene el peso mínimo bajo la Decisión 155 sin cargar `domMax` y con soporte completo para React 19 |
| Persistencia de imágenes docentes | Modelo aditivo `ActivityMediaAsset` separado de `MediaAsset`, guardando `imageAssetId` en `GameDetail.config` e hidratando `imageUrl` prefirmada (`3600 s`) al leer | Preserva el bucket privado de R2 (`G-B10`), evita URLs expiradas en BD y no altera el ciclo de retención de 30 días ni la transcodificación `ffmpeg` de audios `speaking` |
| Límites y formatos de imagen | Solo `PNG`, `JPEG` y `WebP` (sin `SVG`), máximo `2 MiB`, tope `50` imágenes por actividad y redimensionado cliente opcional a `800 × 800 px` | Evita XSS vía SVG, protege los `512 MB` de Render Free y cuida los `10 GB` de R2 Free eliminando EXIF en cliente |
| Regla de combo en vivo | Combo activo (`Racha ×N`) en `memory` y `timed_choice`; en `match`, `order_words` y `drag_drop` el HUD muestra progreso sin revelar corrección antes de pulsar «Finalizar» | Evita filtrar la clave de respuestas antes de la entrega en mecánicas de composición libre |

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-16 | Creación del borrador y pase a `En revisión`: 11 RF, reglas de negocio, contrato de API para `ActivityMediaAsset` en R2 privado, modelo de datos, interfaz Kids/Teens y `GameEditor`, seguridad/CSP y plan de pruebas en dos bloques (`ENG-190` a `ENG-195`) | Redacción de `SPEC-14` solicitada por el líder; materializa decisión 155 (`QOL-02`) para aprobación previa a la Etapa 15 |
| 2026-12-16 | Estado En revisión → Aprobada y precisión de `RF-6` (`motion` con `domAnimation`, `AnimatePresence` y springs sin prop `layout`) | Aprobación explícita del líder del proyecto confirmando la recomendación de `motion` + `domAnimation` y las concreciones de §11; habilita `ENG-190` a `ENG-195` |
| 2026-12-16 | Estado Aprobada → Implementada (`ENG-190` a `ENG-195` completadas con pruebas automatizadas, E2E + `axe` `wcag22aa`, bundle Worker `0.727 MB` gzip y guardrails en verde; pendiente validación manual en dispositivos reales para `Verificada`) | Implementación completa de `SPEC-14` y sincronización documental |
