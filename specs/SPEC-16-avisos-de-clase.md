# SPEC-16 — Avisos de clase

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 17 — Avisos de clase |
| Tareas | ENG-210 a ENG-216 |
| Referencias | CONTEXT §2.4, §3, §5.1–§5.2, §6, §8–§10, §14 (decisiones 20, 34, 58, 64, 67, 73, 76, 80–83, 88, 122, 126, 133, 141, 149, 150, 155, 157–159), §16–§17 · architecture §3.1–§3.3, §3.6, §3.8, §4.1–§4.3, §6.2–§6.3, §8.1–§8.5, §10.2–§10.3, §13, §14.12 · SPEC-01, SPEC-02, SPEC-03, SPEC-05, SPEC-09, SPEC-10, SPEC-14, SPEC-15 |
| Aprobada por / fecha | Líder del proyecto · 2026-12-23 |

## 1. Contexto y objetivo

La profesora necesita comunicar recordatorios, indicaciones de clase, enlaces y material de apoyo (imágenes y documentos PDF) a toda su organización, a uno o varios grupos o a estudiantes puntuales, sin convertirlos en una `Assignment` evaluable. Hoy existen tareas calificables ([SPEC-04](./SPEC-04-asignacion.md)), comentarios por intento ([SPEC-07](./SPEC-07-revision-y-feedback.md)) y enlaces por nivel en «Contenido extra» ([SPEC-10](./SPEC-10-contenido-extra.md)), pero falta un espacio de **Avisos** informativos tipo Classroom.

Esta spec materializa la **Decisión 159** (Ronda 26, 2026-12-23, [CONTEXT §14](../.agents/CONTEXT.md)) manteniendo el coste en `$0/mes` (decisiones 149 y 150: Workers Free `<= 3 MB` gzip, Render Free 512 MB, Neon Free, R2 Free y Resend Free). La comunicación es estrictamente unidireccional (profesora → alumnos), solo in-app (sin correos), con seguimiento de lectura, adjuntos de imagen y PDF en R2 privado y experiencia diferenciada para Kids (7–10 años, con TTS), Teens (11+) y el panel docente Kids (`SPEC-15`).

## 2. Alcance

- **Incluye:**
  - Contratos Zod en `packages/shared`, 5 tablas Prisma (`Announcement`, `AnnouncementGroup`, `AnnouncementStudent`, `AnnouncementAttachment`, `AnnouncementRead`), 2 enums, migración Prisma Migrate y `FeatureFlag` `announcements` habilitado por defecto (`ENG-210`).
  - Subida directa a R2 privado de imágenes (`JPG/PNG/WebP` `<= 2 MiB`) y **PDFs** (`<= 10 MiB`) con verificación `HeadObject` + *magic bytes*, entrega `inline`/`attachment` y limpieza nocturna en `MaintenanceService` (`ENG-211`).
  - API docente (`AnnouncementsModule`): publicar, editar (contenido, adjuntos y destinatarios), fijar arriba (máx. 3 por organización), eliminar con limpieza en R2, consultar «Leído por X de Y alumnos» y conmutar el flag `announcements` (`ENG-212`).
  - API de estudiante: listar avisos visibles según membresía dinámica actual, contador de no leídos, marcar lectura idempotente y URLs prefirmadas de adjuntos con anti-IDOR (`ENG-213`).
  - UI docente `/anuncios` (etiquetada **«Avisos»** en *Docencia*, estética Kids `SPEC-15`) y botón rápido en `/grupos/[id]` (`ENG-214`).
  - UI estudiante: bloque compacto en `/inicio` (2–3 avisos), ítem `Avisos` en `StudentNav` con badge de no leídos y vista `/avisos` (Kids con `ListenButton` TTS + «¡Entendido!», y Teens) (`ENG-215`).
  - Pruebas integrales (PostgreSQL 18, MinIO/R2 real, Playwright E2E + `axe` `wcag22aa`, bundle Worker `<= 3 MB` gzip, guardrails) y actualización de `planning/manual-profesora.md` (`ENG-216`).
- **No incluye (y dónde se cubre):**
  - Comentarios, respuestas o reacciones de alumnos, muro social público o sección de padres ([CONTEXT §2.4](../.agents/CONTEXT.md), Decisión 159).
  - Correos electrónicos (Resend) o notificaciones push al publicar avisos (Decisión 159, protege cuota Resend Free).
  - Borradores, programación futura (`publish_at`) o papelera/archivado separado (diferido).
  - Notas de voz docentes, videos embebidos (`iframe`), archivos Office o visor PDF en JS (`pdf.js`) dentro del bundle web.
  - WebSockets / tiempo real ([CONTEXT §2.4](../.agents/CONTEXT.md)) e impacto en notas, estrellas, rachas (`ProgressEvent`) o estadísticas (`SPEC-08`).

## 3. Requisitos funcionales

**RF-1 — Esquemas compartidos, modelo multi-tenant y `FeatureFlag` `announcements`.** ENG-210; decisiones 67, 80, 83, 159; architecture §6.2–§6.3.

- **Dado** el esquema Prisma de `SPEC-14` (27 modelos)
  **Cuando** se aplica la migración aditiva con Prisma Migrate y los seeds
  **Entonces** existen `announcements`, `announcement_groups`, `announcement_students`, `announcement_attachments` y `announcement_reads` con `organization_id` directo e índices, los enums `AnnouncementTargetScope` y `AnnouncementAttachmentKind`, y el flag `announcements` con `enabled = true`; `apps/api/test/schema.spec.ts` valida los 32 modelos y sus `onDelete`; y `packages/shared` exporta los esquemas Zod y constantes sin `any`.

**RF-2 — Creación docente de avisos con destinatarios combinados, texto, enlaces y adjuntos.** ENG-210, ENG-212; decisiones 20, 34, 159; architecture §4.2, §13.

- **Dado** una profesora (`Role.teacher`) en una organización con `< 500` avisos activos
  **Cuando** envía `POST /api/v1/announcements` con `title?` (`<= 120` chars), `body` (`1..3000` chars), `targetScope` (`all` o `targeted`), `groupIds`/`studentIds` válidos de su organización (al menos uno si `targeted`), `links` (`<= 5`, `http(s):` estrictos) y `attachmentIds` (`<= 5`, estado `ready`, propios de la organización y sin aviso previo)
  **Entonces** el servidor crea el `Announcement`, guarda `AnnouncementGroup`/`AnnouncementStudent` deduplicados y vincula adjuntos en transacción con `created_at` del servidor, respondiendo `201 Created` con `totalRecipientsCount`.
- **Dado** `targetScope = 'targeted'` vacío, referencias ajenas al tenant, alumno `pending_approval`, enlace no `http(s):`, `> 5` enlaces/adjuntos, tope de 500 alcanzado o rol `student`
  **Cuando** se invoca `POST /api/v1/announcements`
  **Entonces** responde `400 VALIDATION_ERROR`, `422 ANNOUNCEMENT_RECIPIENTS_REQUIRED` / `ANNOUNCEMENT_LINKS_LIMIT` / `ANNOUNCEMENT_ATTACHMENTS_LIMIT` / `INVALID_ATTACHMENT_REFERENCE`, `404 NOT_FOUND`, `409 ANNOUNCEMENT_LIMIT_REACHED` o `403 FORBIDDEN` sin persistir cambios.

**RF-3 — Subida directa a R2 privado y confirmación de imágenes y PDFs.** ENG-211; decisiones 34 §21, 149, 155, 159; architecture §7.6.

- **Dado** una profesora que adjunta una imagen (`JPG/PNG/WebP` `<= 2 MiB`) o un PDF (`application/pdf` `<= 10 MiB`)
  **Cuando** llama a `POST /api/v1/announcements/attachments/upload-url`, sube directo a R2 vía `PUT` prefirmado y confirma con `POST /api/v1/announcements/attachments/:id/confirm`
  **Entonces** el servidor verifica tamaño real con `HeadObject` e inspecciona los bytes iniciales en R2 (*magic bytes* `%PDF-` para PDF; cabeceras y dimensiones `[16..4096]` para imagen), sanitiza `original_filename`, promueve el objeto a clave confirmada, marca `status = ready` y devuelve `{ id, kind, originalFilename, mimeType, sizeBytes, width, height, status: 'ready' }` sin pasar el binario por RAM de Render.
- **Dado** un archivo que supera `2 MiB`/`10 MiB`, MIME no permitido o *magic bytes* inválidos (p. ej. HTML/ejecutable renombrado a `.pdf`)
  **Cuando** solicita firma o confirma en `/confirm`
  **Entonces** responde `413 IMAGE_FILE_TOO_LARGE` / `413 PDF_FILE_TOO_LARGE` o `422 INVALID_ATTACHMENT_FORMAT` y elimina el objeto staging en R2.

**RF-4 — Entrega segura de adjuntos (`inline`/`attachment`) y limpieza nocturna en R2.** ENG-211, ENG-213; decisiones 34 §21, 64, 76, 159; architecture §4.5, §7.6.

- **Dado** la profesora de la organización o un estudiante aprobado con visibilidad actual sobre el aviso
  **Cuando** solicita `GET /api/v1/me/announcements/:id/attachments/:attachmentId/url?disposition=inline|attachment` (alumno) o `GET /api/v1/announcements/:id/attachments/:attachmentId/url?disposition=inline|attachment` (profesora)
  **Entonces** el servidor verifica `organization_id`, pertenencia y permisos, y devuelve `{ url, expiresInSeconds: 300, originalFilename, mimeType }` firmando `ResponseContentType` y `ResponseContentDisposition` con nombre sanitizado.
- **Dado** un alumno fuera del alcance vigente del aviso, tras cambiar de grupo o de otro tenant
  **Cuando** pide la URL de un adjunto
  **Entonces** recibe `404 ANNOUNCEMENT_NOT_FOUND` sin firmar URL (anti-IDOR).
- **Dado** adjuntos `pending_upload` `> 24 h` o `pending_delete`
  **Cuando** corre `announcement_attachments_cleanup` en `MaintenanceService` (registrado en `ScheduledJobRun`)
  **Entonces** borra los objetos físicos en R2 y actualiza su estado en BD sin huérfanos.

**RF-5 — Edición sin reiniciar lecturas, tope atómico de 3 fijados y eliminación definitiva.** ENG-212, ENG-214; decisiones 67, 159; architecture §6.2, §13.

- **Dado** una profesora que actualiza un aviso vía `PATCH /api/v1/announcements/:id`
  **Cuando** edita título, cuerpo, enlaces, adjuntos o destinatarios
  **Entonces** la transacción actualiza el aviso, fija `edited_at = now()` del servidor, conserva las filas `AnnouncementRead` existentes y elimina en R2 cualquier adjunto retirado.
- **Dado** una organización con 3 avisos fijados (`is_pinned = true`)
  **Cuando** intenta fijar un cuarto (`PATCH /api/v1/announcements/:id/pin` o al crear/editar con `isPinned: true`)
  **Entonces** la transacción serializada responde `409 ANNOUNCEMENT_PIN_LIMIT_REACHED`; desfijar limpia `pinned_at = null` y libera cupo.
- **Dado** `DELETE /api/v1/announcements/:id`
  **Cuando** la profesora confirma la eliminación
  **Entonces** elimina los adjuntos en R2 (o marca `pending_delete` ante fallo transitorio) y borra el aviso en BD en cascada respondiendo `204 No Content`, desapareciendo de inmediato para los alumnos.

**RF-6 — Conteo y detalle de lecturas («Leído por X de Y alumnos»).** ENG-212, ENG-214; decisiones 73, 159.

- **Dado** un aviso y su universo destinatario actual `Y` (alumnos `approved` de `all`, o unión deduplicada de miembros vigentes en `AnnouncementGroup` y alumnos en `AnnouncementStudent`)
  **Cuando** la profesora consulta `GET /api/v1/announcements` o `GET /api/v1/announcements/:id/reads`
  **Entonces** obtiene `readCount` (`X`, lecturas dentro de `Y`), `totalRecipientsCount` (`Y`), y las listas `readBy` (`studentId`, `studentName` de `User.name`, `groupName`, `readAt`) y `unreadBy` filtradas por `organization_id`.

**RF-7 — Visibilidad dinámica para el estudiante, orden y contador de no leídos.** ENG-213, ENG-215; decisiones 73, 159; architecture §6.4.

- **Dado** un estudiante `approved` en el Grupo A
  **Cuando** consulta `GET /api/v1/me/announcements` y `GET /api/v1/me/announcements/unread-count`
  **Entonces** recibe solo avisos de su organización para `all`, Grupo A o su `studentId`, ordenados por `is_pinned DESC, pinned_at DESC NULLS LAST, created_at DESC`, con `isRead`, `readAt` y `unreadCount` exacto (sin exponer otros destinatarios).
- **Dado** un alumno recién aprobado en Grupo A o trasladado de Grupo A a Grupo B (`PUT /students/:id/group`)
  **Cuando** consulta `GET /api/v1/me/announcements`
  **Entonces** el nuevo ve avisos vigentes de Grupo A y `all`; el trasladado deja de ver los exclusivos de Grupo A, ve los de Grupo B y conserva los individuales.

**RF-8 — Registro idempotente de lectura sin impacto académico ni gamificado.** ENG-213, ENG-215; decisiones 37, 71, 159; architecture §9.1.

- **Dado** un estudiante `approved` con visibilidad actual sobre un aviso
  **Cuando** invoca `POST /api/v1/me/announcements/:id/read`
  **Entonces** inserta o conserva idempotentemente `AnnouncementRead` con `read_at` del servidor, responde `200 { announcementId, readAt }`, reduce `unreadCount` y **no** genera `Attempt`, `ProgressEvent`, estrellas ni cambios en rachas o estadísticas; si no tiene visibilidad responde `404 ANNOUNCEMENT_NOT_FOUND`.

**RF-9 — Panel docente `/anuncios` (diseño Kids `SPEC-15`) y atajo desde `/grupos/[id]`.** ENG-214; decisiones 133, 141, 157–159; SPEC-15.

- **Dado** la profesora en `TeacherShell` (`data-teacher-theme="kids"`)
  **Cuando** entra a **«Avisos»** (`/anuncios` en *Docencia*) o pulsa **«Publicar aviso a este grupo»** en `/grupos/[id]`
  **Entonces** dispone de filtros (alcance/grupo, fijados), contador «Leído por X de Y» con modal de detalle, formulario con `react-hook-form` + Zod y TanStack Query (título opcional, cuerpo `0/3000`, selector «Todos los alumnos» vs. «Destinatarios seleccionados» combinado de grupos/alumnos, máx. 5 enlaces, subida de máx. 5 imágenes/PDFs con progreso, fijado con aviso al tope de 3, edición y diálogo destructivo serio de eliminación); desde `/grupos/[id]` llega con el grupo preseleccionado; y `proxy.ts` redirige a `Role.student` fuera de `/anuncios`.

**RF-10 — Portal del estudiante Kids y Teens (`/inicio`, `StudentNav` y `/avisos`).** ENG-215; decisiones 29, 122, 133, 141, 159; architecture §3.1, §10.2–§10.3; SPEC-09.

- **Dado** un estudiante en `/inicio` con `flags.announcements === true`
  **Cuando** tiene avisos visibles
  **Entonces** ve arriba un bloque compacto (máx. 2–3 avisos fijados/recientes con «Nuevo» y «Ver todos los avisos») manteniendo las tareas asignadas a `<= 2` clics; y `StudentNav` muestra **`Avisos`** con badge de no leídos, objetivos táctiles `>= 48 × 48 px` y `0` overflow en `360 × 800`.
- **Dado** un estudiante en `/avisos`
  **Cuando** lee un aviso con texto, enlaces, imágenes o PDFs
  **Entonces** **Kids** (7–10) muestra *«Avisos de tu profe»*, botón **«Escuchar»** (`ListenButton` TTS) y **«¡Entendido!»**; **Teens** (11+) muestra diseño limpio y marcado automático al abrir; imágenes abren en vista ampliada accesible; PDFs muestran nombre, peso, **«Abrir PDF»** (`inline`) y **«Descargar»** (`attachment`); el cuerpo se renderiza en texto plano sin `dangerouslySetInnerHTML`; Service Worker aplica `NetworkOnly` (sin Cache Storage) y `logoutSharedDevice` limpia caché de TanStack Query.

**RF-11 — Flag `announcements` y baja atómica de alumno.** ENG-210, ENG-212, ENG-213; decisiones 83, 103, 124, 159; SPEC-05, SPEC-10.

- **Dado** `PATCH /api/v1/feature-flags/announcements` con `{ enabled: false }`
  **Cuando** la sección está oculta
  **Entonces** `/anuncios` sigue accesible para la profesora (con banner de sección oculta), mientras `StudentNav` oculta «Avisos», `/inicio` omite el bloque, `/avisos` muestra estado no disponible y `/api/v1/me/announcements*` responde `403 ANNOUNCEMENTS_DISABLED`.
- **Dado** `DELETE /api/v1/students/:id`
  **Cuando** se ejecuta la baja del alumno
  **Entonces** sus filas en `AnnouncementStudent` y `AnnouncementRead` se eliminan en cascada sin huérfanos ni alterar avisos docentes.

**RF-12 — Compuertas de calidad, WCAG 2.2 AA, Worker y manual docente.** ENG-216; decisiones 129, 133, 149, 150, 159; CONTEXT §16.

- **Dado** `ENG-210` a `ENG-215` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** pasan todas las pruebas (incluyendo PostgreSQL 18 y MinIO/R2 real), `/anuncios`, `/inicio` y `/avisos` (Kids y Teens) logran `0` violaciones `axe` y `0` overflow en `360×800`/`800×1280`/`1280×800`, el Worker pesa `<= 3 MB` gzip, guardrails arroja `0` errores y `planning/manual-profesora.md` documenta «Avisos».

## 4. Reglas de negocio

1. **Unidireccionalidad (Decisión 159):** solo `Role.teacher` gestiona avisos; `Role.student` solo lee y descarga adjuntos autorizados.
2. **Destinatarios dinámicos (Decisiones 73 y 159):** `all` = todos los `Student` `approved` del tenant; `targeted` = unión deduplicada de miembros vigentes (`left_at IS NULL`) en `AnnouncementGroup` + `AnnouncementStudent` `approved`. `pending_approval` queda excluido.
3. **Límites (Decisiones 126, 149, 155 y 159):** título `<= 120` chars (opcional); cuerpo `1..3000` chars texto plano; `0..5` enlaces `http(s):` (`label <= 80`, `url <= 2048`); `0..5` adjuntos totales (imagen `JPG/PNG/WebP <= 2 MiB` `[16..4096]` px, PDF `<= 10 MiB` `%PDF-`); máx. `3` fijados activos atómicamente; máx. `500` avisos activos por organización.
4. **Edición y lecturas (Decisión 159):** editar fija `edited_at = now()` sin reiniciar `AnnouncementRead`; `X` de `Y` se evalúa sobre los destinatarios vigentes `Y`.
5. **Retención R2 (Decisiones 149 y 159):** adjuntos persisten mientras exista el aviso; al eliminar aviso o retirar adjunto se borran de R2; cron nocturno `announcement_attachments_cleanup` purga `pending_upload > 24 h` y `pending_delete`.
6. **Frontera académica y correos (Decisión 159):** cero `Attempt`, `ProgressEvent`, estrellas, rachas, estadísticas ni correos Resend.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), `JwtAuthGuard` → `RolesGuard` → `TenantContext` (tenant del JWT; sin timestamps de cliente ni `score`). Esquemas Zod en `packages/shared/src/announcements.ts` (`ENG-210`).

### 5.1 Endpoints docentes (`@Roles(Role.teacher)`)

| Método y ruta | Entrada principal | Respuesta |
| --- | --- | --- |
| `POST /announcements/attachments/upload-url` | `{ originalFilename, mimeType, sizeBytes }` | `201 { attachmentId, kind, uploadUrl, expiresInSeconds: 300, requiredHeaders }` |
| `POST /announcements/attachments/:id/confirm` | — | `200 { id, kind, originalFilename, mimeType, sizeBytes, width, height, status: 'ready' }` |
| `GET /announcements` | `offset=0`, `limit=20` (`<=50`), `groupId?`, `pinnedOnly?` | `200 { items: TeacherAnnouncementView[], total, pinnedCount, maxPinned: 3, maxAnnouncements: 500 }` |
| `POST /announcements` | `{ title?, body, targetScope, groupIds?, studentIds?, links?, attachmentIds?, isPinned? }` | `201 TeacherAnnouncementView` |
| `GET /announcements/:id` | — | `200 TeacherAnnouncementView` |
| `PATCH /announcements/:id` | `{ title?, body?, targetScope?, groupIds?, studentIds?, links?, attachmentIds?, isPinned? }` | `200 TeacherAnnouncementView` |
| `PATCH /announcements/:id/pin` | `{ isPinned: boolean }` | `200 TeacherAnnouncementView` |
| `DELETE /announcements/:id` | — | `204 No Content` |
| `GET /announcements/:id/reads` | — | `200 { announcementId, readCount, totalRecipientsCount, readBy, unreadBy }` |
| `GET /announcements/:id/attachments/:attachmentId/url` | `disposition=inline\|attachment` | `200 { url, expiresInSeconds: 300, originalFilename, mimeType }` |
| `PATCH /feature-flags/announcements` | `{ enabled: boolean }` | `200 { key: 'announcements', enabled }` |

### 5.2 Endpoints de estudiante (`@Roles(Role.student)`, `approved`, flag `announcements = true`)

| Método y ruta | Entrada principal | Respuesta |
| --- | --- | --- |
| `GET /me/announcements` | `offset=0`, `limit=20` (`<=50`) | `200 { items: StudentAnnouncementView[], total, unreadCount }` |
| `GET /me/announcements/unread-count` | — | `200 { unreadCount: number }` |
| `POST /me/announcements/:id/read` | — | `200 { announcementId, readAt }` |
| `GET /me/announcements/:id/attachments/:attachmentId/url` | `disposition=inline\|attachment` | `200 { url, expiresInSeconds: 300, originalFilename, mimeType }` |

**Vistas:** `TeacherAnnouncementView` expone metadatos, `targetGroups`, `targetStudents`, `links`, `attachments` (`previewUrl` `inline` para imágenes), `isPinned`, `pinnedAt`, `editedAt`, `createdAt`, `readCount`, `totalRecipientsCount`. `StudentAnnouncementView` omite destinatarios, expone `authorName`, `links`, `attachments`, `isRead`, `readAt`; para PDFs, la URL prefirmada se pide bajo demanda en `/url?disposition=...`.

### 5.3 Errores y rate limiting

- **Códigos nuevos ([architecture §13](../planning/architecture-overview.md)):** `ANNOUNCEMENT_NOT_FOUND` (404), `ANNOUNCEMENT_LIMIT_REACHED` (409), `ANNOUNCEMENT_PIN_LIMIT_REACHED` (409), `ANNOUNCEMENT_RECIPIENTS_REQUIRED` (422), `ANNOUNCEMENT_LINKS_LIMIT` (422), `ANNOUNCEMENT_ATTACHMENTS_LIMIT` (422), `ANNOUNCEMENTS_DISABLED` (403), `PDF_FILE_TOO_LARGE` (413), `INVALID_ATTACHMENT_FORMAT` (422), `INVALID_ATTACHMENT_REFERENCE` (422). Reutiliza `IMAGE_FILE_TOO_LARGE` (413), `VALIDATION_ERROR` (400), `AUTH_UNAUTHORIZED` (401), `FORBIDDEN` (403), `RATE_LIMITED` (429).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** `120 req/min` general autenticado por usuario y `30 req/min` por usuario en `POST /announcements/attachments/upload-url`.

## 6. Modelo de datos

Extensión aditiva sobre `apps/api/prisma/schema.prisma` (27 → **32 modelos**; todos con `organization_id @db.Uuid`, `created_at` y `updated_at @db.Timestamptz` del servidor; Prisma Migrate).

- **Enums:** `AnnouncementTargetScope` (`all`, `targeted`), `AnnouncementAttachmentKind` (`image`, `pdf`).
- **Modelos:**
  - `Announcement` (`announcements`): `id`, `organization_id`, `created_by`, `title?`, `body @db.Text`, `target_scope`, `links Json @default("[]")`, `is_pinned Boolean @default(false)`, `pinned_at?`, `edited_at?`, `created_at`, `updated_at`. Índices: `[organization_id, is_pinned, pinned_at, created_at]`, `[organization_id, target_scope, created_at]`, `[created_by]`.
  - `AnnouncementGroup` (`announcement_groups`): `id`, `organization_id`, `announcement_id`, `group_id`, timestamps. `@@unique([announcement_id, group_id])`, `@@index([organization_id, group_id])`.
  - `AnnouncementStudent` (`announcement_students`): `id`, `organization_id`, `announcement_id`, `student_id`, timestamps. `@@unique([announcement_id, student_id])`, `@@index([organization_id, student_id])`.
  - `AnnouncementAttachment` (`announcement_attachments`): `id`, `organization_id`, `uploaded_by`, `announcement_id?`, `kind`, `original_filename`, `key @unique`, `mime_type`, `size_bytes BigInt`, `width?`, `height?`, `status MediaAssetStatus @default(pending_upload)`, `deleted_at?`, timestamps. Índices: `[organization_id, announcement_id]`, `[organization_id, status, created_at]`, `[uploaded_by]`.
  - `AnnouncementRead` (`announcement_reads`): `id`, `organization_id`, `announcement_id`, `student_id`, `read_at @default(now())`, timestamps. `@@unique([announcement_id, student_id])`, `@@index([organization_id, student_id, read_at])`.
- **`onDelete` explícito (Decisión 80, [architecture §6.2](../planning/architecture-overview.md)):** `Organization` → todos `Restrict`; `User` ← `created_by`/`uploaded_by` `Restrict`; `Announcement` → `AnnouncementGroup`/`AnnouncementStudent`/`AnnouncementRead` `Cascade` y → `AnnouncementAttachment` `SetNull`; `Group` ← `AnnouncementGroup` `Restrict`; `Student` → `AnnouncementStudent`/`AnnouncementRead` `Cascade`.

## 7. Interfaz

Textos en español de Colombia, segregación en `proxy.ts` (`/anuncios` docente, `/avisos` alumno) y WCAG 2.2 AA (decisión 133).

- **Panel docente (`/anuncios` y `/grupos/[id]`):** entrada **`Avisos`** en *Docencia* (`1` clic, tokens Kids de `SPEC-15`); botón «Publicar aviso a este grupo» en `/grupos/[id]` hacia `/anuncios?new=1&groupId={id}`. Estados: esqueletos, vacío (*«Aún no has publicado avisos para tus estudiantes»*), `ErrorState`, banner de flag oculto con conmutador y listado con filtros, insignia «Fijado», «Editado el …» (`America/Bogota`), botón «Leído por X de Y alumnos» (modal *«Ya lo leyeron»* / *«Pendientes por leer»*) y diálogo destructivo *«¿Eliminar este aviso?»*. `data-testid`: `teacher-announcements-list`, `teacher-announcement-card-${id}`, `teacher-announcement-create-button`, `teacher-announcement-form`, `teacher-announcement-pin-${id}`, `teacher-announcement-reads-${id}`, `teacher-announcement-delete-${id}`, `teacher-announcement-visibility-toggle`, `teacher-group-new-announcement`.
- **Portal del estudiante (`/inicio`, `StudentNav` y `/avisos`):** bloque superior compacto en `/inicio` con 2–3 avisos fijados/recientes y enlace «Ver todos los avisos» (`2`–`3` clics, sin mover tareas de su techo de `2` clics); ítem **`Avisos`** en `StudentNav` con badge de no leídos y objetivos `>= 48 × 48 px` sin overflow en `360 × 800`. En `/avisos`: **Kids** (7–10) usa *«Avisos de tu profe»*, botón **«Escuchar»** (`ListenButton` TTS) y **«¡Entendido!»**; **Teens** (11+) usa tarjetas limpias con marcado al abrir. Enlaces en nueva pestaña (`noopener noreferrer`), imágenes en visor accesible y PDFs con nombre, peso, **«Abrir PDF»** y **«Descargar»**. `data-testid`: `student-home-announcements`, `student-nav-announcements`, `student-announcements-unread-badge`, `student-announcements-list`, `student-announcement-card-${id}`, `student-announcement-ack-${id}`, `student-announcement-pdf-open-${attachmentId}`, `student-announcement-pdf-download-${attachmentId}`.
- **Errores mapeados:** `ANNOUNCEMENT_PIN_LIMIT_REACHED` (*«Ya tienes 3 avisos fijados. Quita el fijado de uno para fijar este.»*), `ANNOUNCEMENT_LIMIT_REACHED` (*«Alcanzaste el límite de 500 avisos activos.»*), `PDF_FILE_TOO_LARGE` (*«El PDF supera el límite de 10 MB.»*), `IMAGE_FILE_TOO_LARGE` (*«La imagen supera el límite de 2 MB.»*), `INVALID_ATTACHMENT_FORMAT` (*«Archivo no válido: usa JPG, PNG, WebP o PDF.»*), `ANNOUNCEMENTS_DISABLED` (*«La sección de avisos no está disponible en este momento.»*).

## 8. Seguridad y privacidad

- **Guards y tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext`; `organization_id` obligatorio en toda consulta (prohibido `findUnique` sin tenant); `proxy.ts` solo redirige por rol (decisión 58).
- **Anti-IDOR:** antes de leer, marcar lectura o firmar URL de R2, el servidor valida `approval_status = approved` y pertenencia al alcance vigente del aviso (`404 ANNOUNCEMENT_NOT_FOUND` si no aplica).
- **XSS y binarios:** texto plano sin `dangerouslySetInnerHTML`; enlaces `http(s):` validados en backend y cliente; `HeadObject` + *magic bytes* (`%PDF-`, PNG/JPEG/WebP); entrega desde R2 aislado con URLs de 5 min; CSP intacta (`img-src` ya autoriza R2).
- **Privacidad de menores y tablets compartidas ([architecture §8.5](../planning/architecture-overview.md), decisión 122):** alumnos no ven listas de otros destinatarios ni lecturas; logs y Sentry solo guardan IDs técnicos (cero PII ni texto del aviso); `Cache-Control: no-store`, `NetworkOnly` en SW y purga en `logoutSharedDevice`.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared + Integración API | `SPEC-16 RF-1: schema.spec.ts valida 32 modelos, organization_id y onDelete; seed activa announcements=true y Zod valida límites` |
| RF-2 | Integración API (PostgreSQL 18) | `SPEC-16 RF-2: POST /announcements crea avisos all/targeted deduplicados, rechaza enlaces/límites/tope 500/otros tenants y da 403 a student` |
| RF-3 | Integración API (MinIO/R2 real) | `SPEC-16 RF-3: upload-url y confirm validan HeadObject y magic bytes (%PDF-, JPG/PNG/WebP), rechazan >2 MiB/>10 MiB y archivos renombrados borrando staging` |
| RF-4 | Integración API (PostgreSQL 18 + MinIO) | `SPEC-16 RF-4: firma URLs inline/attachment con nombre sanitizado, aplica 404 anti-IDOR a alumnos fuera de alcance y cron limpia huérfanos en R2` |
| RF-5 | Integración API (PostgreSQL 18 + MinIO) | `SPEC-16 RF-5: PATCH actualiza fijando edited_at conservando lecturas, tope concurrente de 3 fijados responde 409 y DELETE borra R2 y cascada en BD` |
| RF-6 | Integración API (PostgreSQL 18) | `SPEC-16 RF-6: GET /announcements y /reads calculan X de Y dinámico con readBy/unreadBy aislados por organización` |
| RF-7 | Integración API (PostgreSQL 18) | `SPEC-16 RF-7: alumno nuevo ve avisos de su grupo y all; al cambiar de grupo cambia su visibilidad conservando individuales; orden fijados primero` |
| RF-8 | Integración API (PostgreSQL 18) | `SPEC-16 RF-8: POST /me/announcements/:id/read es idempotente, actualiza unreadCount, da 404 fuera de alcance y no crea Attempt ni ProgressEvent` |
| RF-9 | Unitaria Web + Playwright | `SPEC-16 RF-9: /anuncios (diseño Kids SPEC-15) crea, filtra, edita, fija (tope 3), muestra lecturas X de Y y elimina; /grupos/[id] preselecciona grupo y proxy.ts segrega` |
| RF-10 | Unitaria Web + Playwright | `SPEC-16 RF-10: /inicio muestra 2–3 avisos con tareas a <=2 clics, StudentNav muestra badge sin overflow en 360×800, /avisos adapta Kids (TTS + ¡Entendido!) y Teens, abre/descarga PDF y logout limpia caché` |
| RF-11 | Integración API + Playwright | `SPEC-16 RF-11: PATCH /feature-flags/announcements oculta avisos a alumnos (403) conservando acceso docente; DELETE /students/:id borra en cascada sin huérfanos` |
| RF-12 | Build + Playwright Axe + Guardrails | `SPEC-16 RF-12: /anuncios, /inicio y /avisos pasan axe wcag22aa con 0 violaciones y 0 overflow en 360×800/800×1280/1280×800, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** publicar aviso con texto, enlace, imagen y PDF real (2–5 MB) hacia grupo + alumno; comprobar en tablet Android e iOS/Safari PWA «Abrir PDF», «Descargar», «Escuchar» (TTS) en Kids, badge móvil `360 px` y conteo «Leído por X de Y».

## 10. Fuera de alcance y decisiones diferidas

- **Comentarios/respuestas de alumnos y muro social:** excluidos ([CONTEXT §2.4](../.agents/CONTEXT.md), Decisión 159).
- **Correos electrónicos (Resend) o push por aviso:** diferidos (protección de Resend Free, Decisiones 149, 150 y 159).
- **Borradores, programación futura (`publish_at`) y papelera/archivado:** diferidos.
- **Notas de voz docentes, videos embebidos (`iframe`) o visor PDF JS (`pdf.js`):** excluidos (Render 512 MB y Workers Free `<= 3 MB` gzip).
- **WebSockets / tiempo real y caché offline de avisos/PDFs:** excluidos ([CONTEXT §2.4](../.agents/CONTEXT.md), Decisiones 117 y 122).
- **Consentimiento legal de menores o entidad `Guardian`:** excluidos definitivamente ([CONTEXT §9](../.agents/CONTEXT.md), decisiones 35 y 36).

## 11. Preguntas abiertas

Ninguna bloqueante a la fecha de esta versión. Todas las decisiones (`Q1`–`Q16`) quedaron cerradas en la **Decisión 159** (Ronda 26, 2026-12-23, [CONTEXT §14](../.agents/CONTEXT.md)), sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md). La aprobación formal de esta spec por el líder habilita el inicio de `ENG-210` a `ENG-216` ([sdd-process §6 y §7](../planning/sdd-process.md)).

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-23 | Creación de `SPEC-16` en estado `En revisión` (12 RF trazados a `ENG-210`–`ENG-216`, contrato API, 5 modelos Prisma, seguridad R2/PDF y plan de pruebas bajo Decisión 159) | Formalización SDD de la Etapa 17 — Avisos de clase tras entrevista de diseño con el líder del proyecto |
| 2026-12-23 | Aprobación formal de `SPEC-16` (`Aprobada`) | Autorización explícita del líder del proyecto para iniciar la implementación de `ENG-210` a `ENG-216` |
| 2026-12-23 | Paso a `Implementada` tras completar `ENG-210`–`ENG-216` (5 modelos Prisma + 2 enums, R2 + `%PDF-`, CRUD/anti-IDOR/cron, `/anuncios`, `/inicio`, `StudentNav`, `/avisos` Kids/Teens, manual docente, Postgres 18 + MinIO reales, Playwright E2E + `axe` `wcag22aa`, Worker `0.86 MB` gzip, guardrails 0 errores). Pendiente validación manual en dispositivos reales para `Verificada` | Cierre de implementación de la Etapa 17 — Avisos de clase |
