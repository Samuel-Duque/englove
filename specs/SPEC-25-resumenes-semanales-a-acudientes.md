# SPEC-25 — Resúmenes semanales opcionales por correo a acudientes

| Campo                | Valor                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado               | Implementada                                                                                                                                                                                                                            |
| Etapa                | 26 — Resúmenes semanales opcionales por correo a acudientes                                                                                                                                                                             |
| Tareas               | ENG-300 a ENG-305                                                                                                                                                                                                                       |
| Referencias          | CONTEXT §2.4, §3, §4, §5.1, §6, §7.2, §9, §10, §14 (decisiones 20, 30, 34, 35, 36, 37, 41, 43, 58, 59, 64, 67, 73, 76, 80, 83, 88, 89, 103, 114, 133, 134, 137, 147, 149, 150, 151, 157, 158, 164, 168), §16–§17 · architecture §3.1, §3.6, §4.3, §4.5, §6.2–§6.5, §7.4, §8.1–§8.5, §10.3, §13 · SPEC-01, SPEC-02, SPEC-03, SPEC-05, SPEC-08, SPEC-15, SPEC-21 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-27                                                                                                                                                                                                         |

## 1. Contexto y objetivo

Las familias de estudiantes de 7 a 14 años desean acompañar si sus hijos entregaron las actividades de inglés de la semana y cuáles vencen pronto, sin necesidad de contar con un usuario propio en la plataforma ni consultarle a la profesora por WhatsApp cada semana. A la vez, la plataforma mantiene reglas estrictas de privacidad de menores ([CONTEXT §9](../.agents/CONTEXT.md), decisión 34 §5), no introduce cuentas, roles ni entidades independientes para acudientes (decisión 35) y opera en producción con presupuesto **`\$0/mes`** sobre **Resend Free** (`100` correos/día y `3.000`/mes; decisiones 149 y 150).

Esta spec cierra la **Ola 5** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) especificando **`FEAT-13`**: un canal opcional (*opt-in*) de **resúmenes semanales de cumplimiento y constancia por correo** enviados al correo del acudiente almacenado en el propio `Student`, reutilizando el remitente único y `MailService` (Resend / Mailpit en local; decisiones 30 y 134) y `ScheduledJobRun` en `MaintenanceService` (decisión 76). El diseño protege tres invariantes críticas: (1) **cero notas numéricas ni feedback textual en el correo** (solo cumplimiento, entregas pendientes próximas y estado de racha semanal); (2) **cuota diaria blindada para Resend Free** (`<= 50–60` resúmenes/día con continuación escalonada el fin de semana e idempotencia estricta por semana ISO); y (3) **baja inmediata en 1 clic sin inicio de sesión** mediante enlace firmado HMAC y encabezados RFC 8058.

Las preguntas `Q25-01` a `Q25-03` (Ronda 34) —incluida la 9.ª plantilla de correo transaccional en [CONTEXT §4](../.agents/CONTEXT.md), la cubeta de rate limiting en [architecture §8.3](../planning/architecture-overview.md) y los nuevos códigos de error en [architecture §13](../planning/architecture-overview.md)— quedaron cerradas y aprobadas en la **Decisión 168** ([CONTEXT §14](../.agents/CONTEXT.md)).

## 2. Alcance

- **Incluye:**
  - Contratos Zod compartidos en `packages/shared` (`StudentView` extendido con `guardianEmail`, `guardianSummaryEnabled` y `guardianSummaryUnsubscribedAt`; constantes y esquemas de configuración y baja en `packages/shared/src/api/weekly-summaries.ts`; extensión de `FeatureFlagsResponseSchema`) (`ENG-300`).
  - Migración aditiva Prisma Migrate: 3 columnas opcionales en `Student` (`guardian_email`, `guardian_summary_enabled`, `guardian_summary_unsubscribed_at`), nueva tabla ligera de idempotencia `WeeklySummaryDelivery` (`weekly_summary_deliveries`) con enum `WeeklySummaryDeliveryStatus` (`sent | skipped | failed`), seed del flag `guardian_summaries` (`enabled = false`, `daily_cap = 50`) y actualización de `apps/api/test/schema.spec.ts` (`38` modelos totales / `37` tablas de tenant + `Organization`) (`ENG-300`).
  - Servicio `WeeklySummaryService`, 9.ª plantilla `'guardian-weekly-summary'` en `apps/api/src/mail/templates.ts` (HTML y texto plano en español de Colombia, sin notas numéricas ni feedback textual, con enlace firmado HMAC de baja y encabezados `List-Unsubscribe` / `List-Unsubscribe-Post`) y cron escalonado en `MaintenanceService` con tope diario configurable (`1..60`, defecto `50`), omisión de semanas sin actividad ni pendientes e idempotencia por `(organization_id, student_id, iso_week)` (`ENG-301`).
  - Endpoint público firmado `POST /api/v1/public/weekly-summaries/unsubscribe` (JSON y `application/x-www-form-urlencoded` RFC 8058, sin enumeración y con rate limiting dedicado) y gestión docente en `StudentsModule` (`PATCH /students/:id`, `POST /students/:id/approve`) y `FeatureFlagsModule` (`PATCH /feature-flags/guardian_summaries`) (`ENG-302`).
  - Interfaz docente (`SPEC-15`, diseño Kids, WCAG 2.2 AA): tarjeta global «Resúmenes semanales a acudientes» en `/inicio` y campos dedicados de correo del acudiente, opt-in y aviso/reactivación de baja en `/alumnos/[id]` (más campo opcional de correo en aprobación de solicitudes), junto con página pública accesible `/baja-resumen` habilitada en `proxy.ts` (`ENG-303`).
  - Pruebas de integración en PostgreSQL 18 + Mailpit real (`ENG-304`) y compuerta de cierre con Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, Worker `<= 3 MB` gzip, guardrails `0` errores y actualización de `planning/manual-profesora.md` (`ENG-305`).
- **No incluye (y dónde se cubre):**
  - Entidad, tabla o rol `Guardian`, cuentas de acceso o pantallas para `parent` ([CONTEXT §2.4 y §3](../.agents/CONTEXT.md), decisión 35).
  - Módulo, tabla o flujo de consentimiento legal de menores (`ConsentRecord`, `ConsentStatus`, `ConsentMethod`; [CONTEXT §2.4 y §9](../.agents/CONTEXT.md), decisión 36).
  - Envío de notas numéricas (`0,0–5,0`), promedios, feedback textual docente, stickers, audios del portafolio ni rankings en correos (privacidad de menores, decisión 34 §5; `SPEC-24` §10).
  - Notificaciones por WhatsApp, SMS o mensajería bidireccional con acudientes (fuera de alcance / presupuesto `\$0/mes`).
  - Envío manual inmediato («Enviar ahora») o vista previa personalizada por alumno con envíos ad hoc en v1: diferido a evolución posterior si la profesora lo solicita.
  - Cambio de correo de acceso del estudiante (`User.email`): sigue cubierto por `SPEC-02` (OTP) y `SPEC-03` (cambio administrativo docente con `AuditLog`).

## 3. Requisitos funcionales

**RF-1 — Contratos Zod compartidos, migración Prisma aditiva (`38` modelos) y flag `guardian_summaries` apagado por defecto.** ENG-300; decisiones 20, 35, 36, 41, 67, 80, 83, 88, 89; architecture §6.2–§6.5.

- **Dado** `packages/shared`, `apps/api/prisma/schema.prisma`, la migración aditiva Prisma Migrate y los seeds canónicos (`seed.ts`, `seed-dev.ts`)
  **Cuando** se validan los contratos compartidos y corre `apps/api/test/schema.spec.ts`
  **Entonces** `Student` incorpora `guardian_email String? @db.VarChar(255)`, `guardian_summary_enabled Boolean @default(false)` y `guardian_summary_unsubscribed_at DateTime? @db.Timestamptz`, existe el nuevo modelo `WeeklySummaryDelivery` (`weekly_summary_deliveries`) con `organization_id` (`onDelete: Restrict`), `student_id` (`onDelete: Cascade`), `iso_week String @db.VarChar(10)`, `status WeeklySummaryDeliveryStatus` (`sent`, `skipped`, `failed`), `sent_at DateTime? @db.Timestamptz`, restricción única `@@unique([organization_id, student_id, iso_week])` e índices `(organization_id, iso_week, status)` y `(organization_id, sent_at)`, el esquema totaliza `38` modelos (`37` tablas de tenant con `organization_id` directo + `Organization`) sin introducir ninguna entidad o enum retirado, los seeds crean `FeatureFlag(key = 'guardian_summaries', enabled = false, config = { daily_cap: 50 })`, y `FeatureFlagsService.getConfiguration()` devuelve `flags.guardian_summaries = false` y `config.guardian_summary_daily_cap = 50` de forma retrocompatible incluso si una organización existente aún no tiene esa fila.

**RF-2 — Agregación server-side del resumen semanal de cumplimiento y constancia sin notas numéricas.** ENG-301; decisiones 24, 34 §5, 43, 73, 137, 151, 164; SPEC-05, SPEC-08, SPEC-21.

- **Dado** un estudiante `approved` de una organización con `flags.guardian_summaries === true`, `guardian_email` no nulo y `guardian_summary_enabled === true`
  **Cuando** `WeeklySummaryService` calcula el resumen para la semana ISO vigente en zona `America/Bogota` (lunes `00:00` hasta el instante del servidor)
  **Entonces** consolida únicamente datos de cumplimiento y constancia del propio alumno filtrados por `organization_id`: primer nombre (`extractDisplayName(User.name)`), cantidad y hasta `5` títulos de actividades asignadas entregadas/completadas en la semana ISO (`Attempt.status IN ('graded', 'pending_review')`, excluyendo `ActivityType.game` y asignaciones canceladas), cantidad de partidas de práctica en microjuegos de la semana (si `> 0`), cantidad y hasta `5` títulos con fecha límite en `America/Bogota` de asignaciones activas no canceladas del grupo vigente que vencen en los próximos `7` días o vencieron dentro de la semana actual sin intento completado, y estado de racha semanal (`GamificationService`); si `completedCount === 0 && gamesPlayedCount === 0 && upcomingPendingCount === 0`, marca al alumno como omitido (`skipped`) sin invocar `MailService` y nunca incluye notas numéricas, promedios, estrellas, feedback textual, audios ni comparaciones con terceros (Decisión 168).

**RF-3 — Plantilla `'guardian-weekly-summary'`, token HMAC de baja y encabezados RFC 8058.** ENG-301; decisiones 30, 34 §5, 134, 147; architecture §7.4, §8.5.

- **Dado** un resumen semanal elegible con al menos una entrega, partida o pendiente próximo
  **Cuando** `MailService` renderiza y envía la plantilla `'guardian-weekly-summary'` mediante Resend (o Mailpit SMTP en `APP_ENV=local`)
  **Entonces** utiliza el mismo remitente único `MAIL_FROM` y `renderEmailLayout`, escapa todo texto dinámico con `escapeHtml`, usa un asunto neutro sin PII (`Resumen semanal de progreso en Upward English`), omite por completo notas numéricas (`0,0–5,0` / `0.0–5.0`), promedios, feedback textual y correos de otros usuarios en HTML y texto plano, firma un token HMAC-SHA256 compacto con vigencia de `90` días que vincula `(organizationId, studentId, sha256Prefix(guardianEmail))`, incluye en el correo el enlace visible «Dejar de recibir estos resúmenes» hacia `${WEB_BASE_URL}/baja-resumen?token=<token>`, adjunta los encabezados `List-Unsubscribe` y `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, envía `idempotencyKey = guardian-summary:${organizationId}:${studentId}:${isoWeek}`, y no escribe en logs ni Sentry el correo del acudiente, el nombre del alumno ni el token.

**RF-4 — Cron escalonado de envío semanal con tope diario para Resend Free e idempotencia estricta.** ENG-301; decisiones 64, 76, 114, 149, 150; architecture §4.5.

- **Dado** `MaintenanceService` operando en instancia única de Render Free con el cron programado en `America/Bogota` (viernes `17:00`, con continuación escalonada sábado `10:00` y domingo `10:00`; Decisión 168)
  **Cuando** se ejecuta la corrida para una organización con `flags.guardian_summaries === true`
  **Entonces** (a) coordina la ejecución mediante `ScheduledJobRun` (`job_key = 'guardian_weekly_summary'`, `period_key = <isoWeek>:<YYYY-MM-DD>`) evitando corridas simultáneas; (b) si `flags.guardian_summaries === false`, no consulta destinatarios ni envía correos; (c) calcula el remanente diario permitido como `max(0, dailyCap - sentTodayCount)` contando filas `WeeklySummaryDelivery` con `status = 'sent'` cuyo `sent_at` cae en el día calendario actual (`America/Bogota`), respetando estrictamente `dailyCap` (`1..60`, defecto `50`); (d) procesa en orden determinista (`student.id ASC`) únicamente alumnos sin registro `sent` o `skipped` en `(organization_id, student_id, iso_week)` hasta agotar el remanente diario, registrando `sent` (con `sent_at = now()`), `skipped` (sin actividad/pendientes) o `failed` (reintentable en la corrida siguiente sin duplicar a los ya `sent`); y (e) ante una re-ejecución del mismo `isoWeek` o un reinicio de Render a mitad del lote, envía `0` correos duplicados.

**RF-5 — Baja pública en 1 clic firmada con HMAC sin enumeración y protección anti-prefetch.** ENG-302; decisiones 34 §20, 59, 64; architecture §8.3, §8.5.

- **Dado** un acudiente (desde `/baja-resumen?token=...` o un cliente de correo ejecutando RFC 8058 `List-Unsubscribe=One-Click`)
  **Cuando** envía `POST /api/v1/public/weekly-summaries/unsubscribe` (en JSON `{ token }` o `application/x-www-form-urlencoded` con `token` en query)
  **Entonces** (a) el endpoint `@Public()` aplica rate limiting dedicado (`20 req/min` por IP → `429 RATE_LIMITED`) y valida la firma HMAC en tiempo constante (`timingSafeEqual`) y la vigencia `<= 90` días; (b) ante token ausente, malformado, expirado o con firma inválida responde `400 UNSUBSCRIBE_TOKEN_INVALID` sin revelar si existe cuenta o correo; (c) ante token válido, si el estudiante existe en `organization_id` y `sha256Prefix(student.guardian_email)` coincide, actualiza atómicamente `guardian_summary_enabled = false` y `guardian_summary_unsubscribed_at = now()` (idempotente si ya estaba deshabilitado); (d) devuelve siempre `200 OK` uniforme `{ unsubscribed: true, message: 'Si este correo estaba suscrito, ya no recibirás resúmenes semanales de Upward English.' }` incluso si el estudiante ya fue eliminado o cambió de correo (sin enumeración); y (e) no expone ningún endpoint `GET` que ejecute la mutación de baja, evitando bajas accidentales por *prefetch* de filtros antispam.

**RF-6 — Gestión docente de preferencias por alumno y configuración global por organización.** ENG-302; decisiones 35, 41, 67, 103, 124; SPEC-03, SPEC-05.

- **Dado** una profesora (`Role.teacher`) operando `PATCH /api/v1/students/:id`, `POST /api/v1/students/:id/approve` o `PATCH /api/v1/feature-flags/guardian_summaries`
  **Cuando** actualiza `guardianEmail`, `guardianSummaryEnabled` o el interruptor global `guardian_summaries`
  **Entonces** (a) `guardianEmail` se valida como correo RFC válido (`<= 255` chars, normalizado a minúsculas) o `null`/vacío para borrarlo; borrar `guardianEmail` desactiva automáticamente `guardian_summary_enabled = false`; (b) activar `guardianSummaryEnabled = true` sin `guardianEmail` válido responde `422 GUARDIAN_EMAIL_REQUIRED`, y sobre un alumno en `pending_approval` en `PATCH /students/:id` responde `409 STUDENT_NOT_APPROVED`; (c) si el alumno tiene `guardian_summary_unsubscribed_at != null` y se intenta activar `guardianSummaryEnabled = true` para el mismo `guardianEmail` sin `confirmResubscribe: true`, responde `409 GUARDIAN_SUMMARY_UNSUBSCRIBED` (Decisión 168); con `confirmResubscribe: true` o al cambiar a un `guardianEmail` distinto, limpia `guardian_summary_unsubscribed_at = null`; (d) `PATCH /api/v1/feature-flags/guardian_summaries` valida `{ enabled: boolean, dailyCap?: number }` (`dailyCap` entero `1..60`), actualiza únicamente la fila `key = 'guardian_summaries'` preservando las demás filas/parámetros y devuelve `OrganizationConfiguration`; (e) un `student` recibe `403 FORBIDDEN` en estas rutas mutantes y jamás recibe `guardianEmail` ni `guardianSummary*` en endpoints `/me/*`; (f) una petición cross-tenant recibe `404 STUDENT_NOT_FOUND`; y (g) `DELETE /api/v1/students/:id` elimina en cascada todas las filas `WeeklySummaryDelivery` del alumno sin dejar huérfanos.

**RF-7 — Interfaz docente para resúmenes semanales en `/inicio` y `/alumnos/[id]`.** ENG-303; decisiones 133, 157, 158; SPEC-15.

- **Dado** la profesora operando el panel docente (`data-teacher-theme="kids"`, `SPEC-15`)
  **Cuando** consulta `/inicio` o edita un estudiante en `/alumnos/[id]` (o aprueba una solicitud en `/alumnos`)
  **Entonces** (a) en `/inicio` dispone de la tarjeta «Resúmenes semanales a acudientes» con interruptor global accesible (`>= 48 px`, `aria-pressed`), selector de tope diario (`10–60`, defecto `50`), estado explícito «Activado» / «Desactivado» y explicación de horario y privacidad sin notas numéricas; (b) en `/alumnos/[id]` la tarjeta «Datos personales y acudiente» separa `Contacto del acudiente (teléfono o WhatsApp)` de `Correo del acudiente para resumen semanal`, ofrece el conmutador «Enviar resumen semanal por correo» (deshabilitado con ayuda si falta correo o si el alumno está pendiente), muestra aviso no bloqueante si el interruptor global está apagado, muestra la insignia con fecha `America/Bogota` si el acudiente se dio de baja y abre un diálogo accesible de confirmación antes de enviar `confirmResubscribe: true` si la profesora decide reactivarlo; y (c) en `/alumnos` (modal de aprobación) puede registrar opcionalmente `Correo del acudiente` manteniendo `guardianSummaryEnabled = false` por defecto.

**RF-8 — Página pública `/baja-resumen` y permiso en `proxy.ts`.** ENG-303; decisiones 58, 81, 133; architecture §3.1, §3.6, §10.3.

- **Dado** cualquier persona (sin sesión o incluso con sesión activa en una tablet compartida) abriendo `/baja-resumen?token=<token>`
  **Cuando** la página carga en `apps/web`
  **Entonces** `proxy.ts` permite el acceso directo sin redirigir a `/login` ni a `/inicio`, el Server Component emite `robots: { index: false, follow: false }` y `referrer: 'no-referrer'`, la vista muestra un diseño accesible WCAG 2.2 AA sin PII del estudiante con botón `>= 48 × 48 px` «Confirmar baja» que invoca `POST /api/v1/public/weekly-summaries/unsubscribe`, gestiona estados cargando, confirmación exitosa («Listo, ya no recibirás resúmenes semanales»), token faltante/inválido y error de red recuperable con «Intentar de nuevo», sin modificar ni cerrar la sesión activa del dispositivo.

**RF-9 — Compuerta de verificación integral PG18 + Mailpit, E2E + Axe, Guardrails y manual docente.** ENG-304, ENG-305; decisiones 129, 133, 134, 149, 150; CONTEXT §16.

- **Dado** `ENG-300` a `ENG-303` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, pruebas de integración contra PostgreSQL 18 y Mailpit real, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se demuestra: (a) `0` envíos cuando el flag global o el opt-in individual está apagado o el alumno no tiene actividad ni pendientes; (b) `0` duplicados ante re-ejecución del mismo `isoWeek`; (c) respeto exacto del `dailyCap` con continuación escalonada entre días; (d) aserción explícita sobre los correos reales en Mailpit verificando ausencia de notas numéricas y feedback textual, presencia de enlace `/baja-resumen?token=...` y encabezados `List-Unsubscribe` / `List-Unsubscribe-Post`; (e) baja en 1 clic funcional (JSON y RFC 8058), sin enumeración, con rechazo `400 UNSUBSCRIBE_TOKEN_INVALID` y bloqueo de reactivación sin `confirmResubscribe`; (f) borrado en cascada en `DELETE /students/:id` y cero PII en logs; (g) `0` violaciones `axe` `wcag22aa` en `360×800`, `800×1280` y `1280×800` y `pnpm check:e2e-quality` verde; (h) Worker `<= 3 MB` gzip y guardrails `0` errores (incluyendo `G-C05`); y (i) `planning/manual-profesora.md` actualizado con la guía de resúmenes semanales.

## 4. Reglas de negocio

1. **Doble compuerta *opt-in* (por organización y por estudiante):** nunca se envía un resumen semanal a menos que se cumplan simultáneamente: (1) `FeatureFlag('guardian_summaries').enabled === true`, (2) `Student.approval_status === 'approved'`, (3) `Student.guardian_email` es un correo válido no nulo, y (4) `Student.guardian_summary_enabled === true`. Ambas compuertas nacen en `false` por defecto.
2. **Privacidad estricta del contenido (Decisión 168; alineado con Decisión 34 §5):** el correo contiene únicamente el primer nombre del estudiante (`User.name`), conteo y títulos de actividades asignadas entregadas durante la semana ISO vigente, conteo de partidas de práctica en microjuegos (si `> 0`), actividades asignadas pendientes con vencimiento próximo (`<= 7` días o vencidas en la semana actual), y estado de racha semanal (`streakWeeks`). Jamás incluye calificaciones `0,0–5,0`, promedios, estrellas, comentarios docentes, audios, respuestas ni comparaciones con compañeros.
3. **Protección de cuota Resend Free (`100 correos/día`, Decisiones 149, 150 y 168):**
   - `daily_cap` es configurable entre `1` y `60` resúmenes/día por organización (defecto `50`), dejando margen diario reservado para correos transaccionales críticos (recuperación de contraseña, aprobaciones, cambios de correo, notificaciones de calificación).
   - Las semanas sin entregas, sin partidas de práctica y sin pendientes próximos se marcan `skipped` sin llamar a Resend.
   - Si el total de suscritos elegibles supera `daily_cap` el viernes a las `17:00 America/Bogota`, los restantes se procesan automáticamente el sábado a las `10:00 America/Bogota` (y domingo `10:00` si hiciera falta) en orden determinista `student.id ASC`.
4. **Ciclo de estado de suscripción y entregas por semana ISO:**

```mermaid
stateDiagram-v2
  [*] --> Desactivado: Nuevo estudiante (opt-in false)
  Desactivado --> Suscrito: Profesora guarda guardian_email y activa opt-in
  Suscrito --> EnviadoSemana: Cron envia resumen (actividad o pendientes > 0 y cuota disponible)
  Suscrito --> OmitidoSemana: Cron omite (0 actividad y 0 pendientes)
  Suscrito --> FalloTransitorio: Error Resend (reintentable en corrida siguiente)
  FalloTransitorio --> EnviadoSemana: Reintento exitoso en corrida escalonada
  EnviadoSemana --> BajaAcudiente: POST public unsubscribe con token HMAC valido
  Suscrito --> BajaAcudiente: POST public unsubscribe con token HMAC valido
  BajaAcudiente --> Suscrito: Profesora confirma reactivacion o cambia guardian_email
  Suscrito --> Desactivado: Profesora desactiva o limpia guardian_email
  BajaAcudiente --> [*]: DELETE /students/:id (cascada WeeklySummaryDelivery)
  Suscrito --> [*]: DELETE /students/:id (cascada WeeklySummaryDelivery)
```

5. **Firma HMAC y vigencia de baja:** la clave de firma se deriva en servidor de forma determinista con `HMAC-SHA256(JWT_SECRET, 'upward-english:weekly-summary-unsubscribe:v1')` (o desde `WEEKLY_SUMMARY_SECRET` opcional si se define en entorno), sin exigir nuevas variables obligatorias en Render. El token lleva versión (`v: 1`), `organizationId`, `studentId`, prefijo de hash SHA-256 (`16` bytes hex) del `guardian_email` normalizado y `iat` (Unix seconds del servidor), con vigencia máxima de `90` días calendario. Cambiar `guardian_email` invalida automáticamente tokens emitidos para el correo anterior.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)). En endpoints autenticados aplican `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`); el tenant sale del JWT y ningún DTO acepta `organization_id`, `score` ni timestamps de servidor (decisiones 24 y 37).

### 5.1 Endpoints nuevos y extendidos

| Método y ruta | Roles / Acceso | Entrada | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `PATCH /feature-flags/guardian_summaries` | `teacher` | `{ enabled: boolean, dailyCap?: number }` (`dailyCap` entero `1..60`) | `200 OrganizationConfiguration` (`flags.guardian_summaries`, `config.guardian_summary_daily_cap`) | `400 VALIDATION_ERROR`, `401`, `403` |
| `GET /feature-flags` | `teacher`, `student` | — | `200 OrganizationConfiguration` extendido con `flags.guardian_summaries` y `config.guardian_summary_daily_cap` | `401`, `403` |
| `PATCH /students/:id` | `teacher` | Campos vigentes + opcionales `guardianEmail?: string \| null`, `guardianSummaryEnabled?: boolean`, `confirmResubscribe?: boolean` | `200 StudentView` extendido con `guardianEmail`, `guardianSummaryEnabled`, `guardianSummaryUnsubscribedAt` | `400 VALIDATION_ERROR`, `401`, `403`, `404 STUDENT_NOT_FOUND`, `409 STUDENT_NOT_APPROVED`, `409 GUARDIAN_SUMMARY_UNSUBSCRIBED`, `422 GUARDIAN_EMAIL_REQUIRED` |
| `POST /students/:id/approve` | `teacher` | Campos vigentes + opcional `guardianEmail?: string \| null` (`guardianSummaryEnabled` siempre inicia `false`) | `200 StudentView` | `400 VALIDATION_ERROR`, `401`, `403`, `404`, `409` |
| `POST /public/weekly-summaries/unsubscribe` | `@Public()` | JSON `{ token: string }` o `application/x-www-form-urlencoded` (`List-Unsubscribe=One-Click`) + query `?token=...` | `200 { unsubscribed: true, message: string }` uniforme sin enumeración | `400 UNSUBSCRIBE_TOKEN_INVALID`, `429 RATE_LIMITED` |

### 5.2 Contratos Zod en `packages/shared` y códigos de error nuevos

Se exportan en `packages/shared/src/api/weekly-summaries.ts` y extensiones en `packages/shared/src/api/students.ts` y `packages/shared/src/api/feature-flags.ts`:

```ts
export const DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP = 50;
export const MIN_GUARDIAN_SUMMARY_DAILY_CAP = 1;
export const MAX_GUARDIAN_SUMMARY_DAILY_CAP = 60;

export const UpdateGuardianSummariesFlagRequestSchema = z.object({
  enabled: z.boolean(),
  dailyCap: z
    .number()
    .int()
    .min(MIN_GUARDIAN_SUMMARY_DAILY_CAP)
    .max(MAX_GUARDIAN_SUMMARY_DAILY_CAP)
    .optional(),
});

export const WeeklySummaryUnsubscribeRequestSchema = z.object({
  token: z.string().min(20).max(512),
});

export const WeeklySummaryUnsubscribeResponseSchema = z.object({
  unsubscribed: z.literal(true),
  message: z.string(),
});
```

- **Códigos nuevos en [architecture §13](../planning/architecture-overview.md) (Decisión 168):** `GUARDIAN_EMAIL_REQUIRED` (`422`), `GUARDIAN_SUMMARY_UNSUBSCRIBED` (`409`) y `UNSUBSCRIBE_TOKEN_INVALID` (`400`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** se añade cubeta pública dedicada `20 req/min` por IP en `POST /api/v1/public/weekly-summaries/unsubscribe` (`429 RATE_LIMITED`); las rutas autenticadas mantienen `120 req/min` por usuario.

## 6. Modelo de datos

Cambio aditivo con **Prisma Migrate** sobre los `37` modelos vigentes (`SPEC-24`, [architecture §6.2–§6.5](../planning/architecture-overview.md)), pasando a **`38` modelos totales** (`37` tablas de tenant con `organization_id` directo + `Organization`). No se crea ninguna entidad ni rol de acudiente (decisión 35) ni módulos o registros legales sobre menores (decisión 36).

### 6.1 Columnas aditivas en `Student` (`students`)

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `guardian_email` | `String? @db.VarChar(255) @map("guardian_email")` | `NULL` | Correo dedicado para resúmenes semanales (separado de `guardian_contact` teléfono/WhatsApp); normalizado en minúsculas |
| `guardian_summary_enabled` | `Boolean @default(false) @map("guardian_summary_enabled")` | `NOT NULL DEFAULT false` | Opt-in explícito por alumno, editable únicamente por `Role.teacher` |
| `guardian_summary_unsubscribed_at` | `DateTime? @db.Timestamptz @map("guardian_summary_unsubscribed_at")` | `NULL` | Timestamp del servidor cuando el acudiente ejecuta la baja en 1 clic |

### 6.2 Nuevo enum `WeeklySummaryDeliveryStatus` y modelo `WeeklySummaryDelivery` (`weekly_summary_deliveries`)

Enum `WeeklySummaryDeliveryStatus`: `sent`, `skipped`, `failed`.

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | FK / `onDelete` / Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | Clave primaria |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | `Organization.id` (`onDelete: Restrict`) |
| `student_id` | `String @db.Uuid` | `NOT NULL` | `Student.id` (`onDelete: Cascade`) |
| `iso_week` | `String @db.VarChar(10)` | `NOT NULL` | Clave de semana ISO en `America/Bogota` (`YYYY-Www`) |
| `status` | `WeeklySummaryDeliveryStatus` | `NOT NULL` | `sent`, `skipped` o `failed` |
| `sent_at` | `DateTime? @db.Timestamptz` | `NULL` | Timestamp de servidor al aceptar envío |
| `created_at` | `DateTime @default(now()) @db.Timestamptz` | `NOT NULL` | Timestamp de servidor |
| `updated_at` | `DateTime @updatedAt @db.Timestamptz` | `NOT NULL` | Timestamp de servidor |

- **Restricciones e índices en `WeeklySummaryDelivery`:**
  - `@@unique([organization_id, student_id, iso_week])` (idempotencia por alumno y semana ISO).
  - `@@index([organization_id, iso_week, status])` (selección rápida de pendientes en corridas escalonadas).
  - `@@index([organization_id, sent_at])` (conteo exacto de envíos del día calendario `America/Bogota` para el `daily_cap` en `< 5 ms`).
- **Minimización de PII:** `weekly_summary_deliveries` **no** almacena copia del `guardian_email` ni el cuerpo del correo; al borrar un alumno (`DELETE /students/:id`), la cascada elimina sus registros de entrega.

## 7. Interfaz

Español de Colombia, conformidad **WCAG 2.2 AA** (decisión 133), objetivos táctiles `>= 48 × 48 px` en controles principales y `/baja-resumen`, `data-teacher-theme="kids"` en panel docente (`SPEC-15`), cero dependencias npm nuevas y sin cambios en `csp.ts` ni en el portal del estudiante (los menores no ven ni editan preferencias de correo de acudientes).

### 7.1 Panel docente (`SPEC-15`, diseño Kids)

1. **Dashboard `/inicio` (`teacher-home.tsx`):**
   - Tarjeta «Resúmenes semanales a acudientes» junto a «Meta semanal de práctica» (`<= 1` clic desde `/inicio`).
   - Muestra insignia de estado («Activado» / «Desactivado»), interruptor accesible (`aria-pressed`, `>= 48 px`), selector de tope diario (`10`, `20`, `30`, `40`, `50`, `60`, defecto `50`) con botón «Guardar configuración» y texto explicativo: *«Envía cada viernes a las 5:00 p. m. un resumen de cumplimiento y constancia (sin notas numéricas) solo a acudientes habilitados.»*
   - Estados: cargando, error recuperable, guardando y confirmación `aria-live="polite"`.
   - `data-testid`: `teacher-guardian-summaries-card`, `teacher-guardian-summaries-toggle`, `teacher-guardian-summaries-cap-select`, `teacher-guardian-summaries-save`.
2. **Ficha del estudiante (`/alumnos/[id]` — `StudentDetailCards.tsx`):**
   - Dentro de «Datos personales y acudiente», conserva `Nombre del acudiente` y `Contacto del acudiente (teléfono o correo)` y añade:
     - En lectura: `Correo para resumen semanal` (`student.guardianEmail || 'Sin registrar'`) y `Resumen semanal` («Activado» / «Desactivado» / «Dado de baja por acudiente el DD/MM/AAAA»).
     - En edición: input `Correo del acudiente para resumen semanal` (`type="email"`, `maxLength={255}`) y casilla/interruptor accesible «Enviar resumen semanal por correo» (`>= 48 px`), deshabilitado con ayuda si el correo está vacío o la cuenta no está aprobada.
     - Banner informativo no bloqueante cuando el interruptor global en `/inicio` está apagado.
     - Modal accesible de confirmación cuando la profesora intenta reactivar el resumen para un correo dado de baja por el acudiente: *«El acudiente solicitó dejar de recibir estos correos el DD/MM/AAAA. ¿Confirmas que pidió reactivarlos?»*
   - `data-testid`: `teacher-student-guardian-email-input`, `teacher-student-guardian-summary-toggle`, `teacher-student-guardian-summary-status`, `teacher-student-resubscribe-confirm`.
3. **Bandeja de solicitudes (`/alumnos`):**
   - Campo opcional `Correo del acudiente (resumen semanal)` en el modal de aprobación, manteniendo el opt-in individual desactivado (`false`) por defecto.

### 7.2 Página pública de baja (`/baja-resumen`)

- Ruta pública accesible sin autenticación (`apps/web/src/app/(public)/baja-resumen/page.tsx`) bajo el layout público de `apps/web` (`(public)`), sin exponer nombre del estudiante ni correo del acudiente.
- Estados:
  - **Confirmación inicial (token presente en query):** título *«Cancelar resúmenes semanales»*, texto *«Si confirmas, dejarás de recibir el resumen semanal por correo de Upward English. La cuenta y las actividades del estudiante seguirán funcionando normalmente.»* y botón primario `>= 48 × 48 px` «Confirmar baja».
  - **Cargando:** botón deshabilitado con texto «Procesando solicitud…».
  - **Éxito:** mensaje claro *«Listo. Si este correo estaba suscrito, ya no recibirás resúmenes semanales de Upward English.»* con enlace seguro a `/`.
  - **Token ausente o inválido (`UNSUBSCRIBE_TOKEN_INVALID`):** *«Este enlace de baja no es válido o ya venció. Si aún recibes correos, pídele a la profesora que desactive el resumen desde la plataforma.»*
  - **Error de red/servidor:** mensaje neutro con botón «Intentar de nuevo».
- `data-testid`: `public-unsubscribe-card`, `public-unsubscribe-confirm`, `public-unsubscribe-success`, `public-unsubscribe-error`, `public-unsubscribe-retry`.

### 7.3 Mensajes de error clave

- `GUARDIAN_EMAIL_REQUIRED`: *«Ingresa un correo electrónico válido del acudiente antes de activar el resumen semanal.»*
- `GUARDIAN_SUMMARY_UNSUBSCRIBED`: *«El acudiente se dio de baja de este correo. Confirma si deseas volver a activarlo.»*
- `UNSUBSCRIBE_TOKEN_INVALID`: *«El enlace de baja no es válido o venció.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** los endpoints docentes exigen `JwtAuthGuard` → `RolesGuard(Role.teacher)` → `TenantContext` + `NoCacheInterceptor`. Todas las consultas a `Student`, `Attempt`, `Assignment`, `FeatureFlag`, `ScheduledJobRun` y `WeeklySummaryDelivery` filtran explícitamente por `organization_id`, sin usar `findUnique` por id sin validar tenant.
- **Separación de roles y privacidad del menor ([CONTEXT §3 y §9](../.agents/CONTEXT.md)):** un `student` recibe `403 FORBIDDEN` en `PATCH /students/:id` y `PATCH /feature-flags/guardian_summaries`, y ningún endpoint `/me/*` devuelve `guardian_email` ni el estado de suscripción del acudiente.
- **Privacidad del contenido del correo (Decisión 34 §5):** la plantilla `'guardian-weekly-summary'` jamás incluye notas numéricas, promedios, feedback textual, respuestas del alumno, audios ni comparaciones con compañeros; usa solo el primer nombre del alumno y asunto neutro sin PII.
- **Seguridad del endpoint público de baja (`@Public()`):** verificación HMAC-SHA256 en tiempo constante (`crypto.timingSafeEqual`), expiración de `90` días, vinculación al hash del `guardian_email` actual, sin mutación por `GET` (protección contra *prefetch* de filtros de correo), respuesta `200` uniforme sin enumeración de alumnos/correos, cabecera `referrer: 'no-referrer'` y `robots: noindex` en `/baja-resumen`, rate limiting dedicado `20 req/min` por IP y compatibilidad segura con `OriginGuard` (permite `POST` RFC 8058 sin cabecera `Origin` y valida `Origin` desde navegador).
- **Cero PII en logs y Sentry ([architecture §8.5](../planning/architecture-overview.md)):** ningún log de `WeeklySummaryService`, `MaintenanceService` o `MailService` registra `guardian_email`, nombres de alumnos/acudientes ni tokens HMAC (solo `organizationId`, `studentId`, `isoWeek` y conteos agregados).
- **Sin entidad de acudiente ni registros legales de menores (Decisiones 35 y 36):** no se crea tabla/rol/módulo de acudientes ni flujos legales; `DELETE /students/:id` purga `WeeklySummaryDelivery` en cascada junto con `Student`.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared + API (`schema.spec.ts`) | `SPEC-25 RF-1: contratos Zod de weekly-summaries y StudentView, schema.prisma con 38 modelos (37 tenant con organization_id), 3 columnas opt-in en Student, WeeklySummaryDelivery con onDelete e índices, y FeatureFlag guardian_summaries apagado por defecto` |
| RF-2 | Integración API (PG18) | `SPEC-25 RF-2: WeeklySummaryService agrega entregadas de semana ISO, prácticas de juegos, pendientes próximos 7d y racha excluyendo game de asignaciones y canceladas, omite alumnos sin actividad/pendientes como skipped y excluye toda nota numérica` |
| RF-3 | Integración API (PG18 + Mailpit) | `SPEC-25 RF-3: plantilla guardian-weekly-summary entregada en Mailpit incluye enlace HMAC /baja-resumen y cabeceras List-Unsubscribe/List-Unsubscribe-Post, escapa HTML, omite notas numéricas y feedback textual, y no registra PII en logs` |
| RF-4 | Integración API (PG18 + Mailpit) | `SPEC-25 RF-4: cron guardian_weekly_summary respeta flag global apagado (0 correos), aplica tope diario dailyCap escalonando viernes->sábado, garantiza 0 duplicados en re-ejecución de la misma semana ISO y registra ScheduledJobRun` |
| RF-5 | Integración API (PG18) | `SPEC-25 RF-5: POST /public/weekly-summaries/unsubscribe valida firma HMAC (JSON y RFC 8058), desactiva opt-in y fija guardian_summary_unsubscribed_at, responde 200 uniforme sin enumeración en alumno borrado, rechaza tokens inválidos/expirados con 400 y aplica rate limit 429` |
| RF-6 | Integración API (PG18) | `SPEC-25 RF-6: PATCH /students/:id valida GUARDIAN_EMAIL_REQUIRED (422), STUDENT_NOT_APPROVED (409) y GUARDIAN_SUMMARY_UNSUBSCRIBED (409) salvo confirmResubscribe o cambio de correo, PATCH /feature-flags/guardian_summaries valida 1..60, student recibe 403, cross-tenant 404 y DELETE /students/:id elimina WeeklySummaryDelivery en cascada` |
| RF-7 | Unitaria Web + Playwright | `SPEC-25 RF-7: UI docente en /inicio permite activar/desactivar guardian_summaries y guardar dailyCap, y /alumnos/[id] edita guardianEmail, switch opt-in, aviso de flag apagado e insignia/modal de reactivación tras baja` |
| RF-8 | Unitaria Web + Playwright | `SPEC-25 RF-8: /baja-resumen accesible en proxy.ts sin sesión y con sesión activa, emite no-referrer/noindex, ejecuta baja por POST y muestra estados éxito, token inválido y error recuperable` |
| RF-9 | E2E + Axe + Guardrails | `SPEC-25 RF-9: flujo completo resúmenes semanales + baja alcanza 0 violaciones axe wcag22aa en 360/800/1280, pnpm check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores (G-C05) y manual-profesora.md actualizado` |

**Validación manual (para `Verificada`):** validar en **correo real (Gmail / Outlook)** y en **Safari iOS, Android Chrome (`360 px`) y escritorio docente (`1280 px`)** el renderizado del correo semanal, la ausencia de notas numéricas, el botón nativo de baja RFC 8058 y la página `/baja-resumen` (incluyendo en un dispositivo con sesión de estudiante abierta).

## 10. Fuera de alcance y decisiones diferidas

- **Entidad, tabla o rol `Guardian` y portal/pantallas para `parent`:** excluidos del piloto ([CONTEXT §2.4 y §3](../.agents/CONTEXT.md), decisión 35).
- **Gestión de consentimiento legal de menores (`ConsentRecord`, `ConsentStatus`, `ConsentMethod`):** excluida del piloto ([CONTEXT §2.4 y §9](../.agents/CONTEXT.md), decisión 36).
- **Notas numéricas, feedback textual docente o enlaces a audios del portafolio en correos:** excluidos por privacidad de menores (decisión 34 §5; `SPEC-24` §10).
- **Envío por WhatsApp / SMS o respuestas bidireccionales de acudientes:** excluidos para mantener presupuesto `\$0/mes` y foco pedagógico.
- **Envío manual ad hoc por alumno («Enviar resumen ahora») o personalización de plantilla/horario por alumno:** diferido a Fase 2 si la profesora lo solicita tras validar adopción en producción.
- **Migración a plan pago de Resend (`> 100 correos/día`):** diferida hasta aviso expreso de la profesora (decisiones 149 y 150).

## 11. Preguntas abiertas

| # | Pregunta | Resolución | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q25-01 | Contenido del correo semanal a acudientes y actualización de `CONTEXT §4` (9.ª plantilla `guardian-weekly-summary`) | **Cerrada (Decisión 168, 2026-12-27):** El correo incluye únicamente cumplimiento y constancia (primer nombre del alumno, entregadas de la semana ISO, partidas de práctica si `> 0`, pendientes próximos `<= 7` días y racha semanal), **sin notas numéricas, promedios, feedback textual ni comparaciones** (Decisión 34 §5). Registrada la 9.ª plantilla `'guardian-weekly-summary'` en `CONTEXT §4` y `§14`. | Líder del proyecto | Cerrada | — |
| Q25-02 | Horario del cron semanal y tope diario de protección para Resend Free | **Cerrada (Decisión 168, 2026-12-27):** Cron programado cada **viernes a las `17:00 America/Bogota`** con continuación escalonada sábado y domingo `10:00 America/Bogota`, `daily_cap` configurable en `1..60` (defecto **`50` correos/día** para blindar Resend Free) y omisión `skipped` en semanas sin entregas ni pendientes próximos. | Líder del proyecto | Cerrada | — |
| Q25-03 | Política de reactivación tras baja del acudiente y ubicación del interruptor global `guardian_summaries` | **Cerrada (Decisión 168, 2026-12-27):** Baja en 1 clic (`POST /api/v1/public/weekly-summaries/unsubscribe`) marca `guardian_summary_enabled = false` y `guardian_summary_unsubscribed_at = now()`; `/alumnos/[id]` muestra la fecha de baja y exige confirmación explícita (`confirmResubscribe: true`, `409 GUARDIAN_SUMMARY_UNSUBSCRIBED`) para reactivar el mismo correo (o limpia la marca al cambiar `guardian_email`). El interruptor global `guardian_summaries` (apagado por defecto) vive en `/inicio` docente. | Líder del proyecto | Cerrada | — |

*(Sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md) ni preguntas abiertas bloqueantes tras la Ronda 34 / Decisión 168.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-27 | Creación del borrador de `SPEC-25` (`Estado: Borrador`, 9 RF trazados a `ENG-300`–`ENG-305`, 3 columnas opt-in en `Student`, tabla de idempotencia `WeeklySummaryDelivery` llevando el esquema a `38` modelos / `37` tenant, `FeatureFlag` `guardian_summaries` apagado por defecto, plantilla `'guardian-weekly-summary'` sin notas numéricas con HMAC + RFC 8058, cron escalonado con tope diario Resend Free, baja pública `/baja-resumen` sin enumeración y preguntas `Q25-01`–`Q25-03` en §11) | Formalización SDD inicial de la Etapa 26 (`FEAT-13`, cierre de la Ola 5 del Plan Maestro SDD; requiere confirmación del líder en `Q25-01`–`Q25-03` y registro de Ronda 34 en `CONTEXT §14` antes de pasar a `En revisión` / `Aprobada`) |
| 2026-12-27 | Aprobación formal (`Estado: Aprobada`, `Aprobada por / fecha: Líder del proyecto / 2026-12-27`) y cierre de `Q25-01`–`Q25-03` en §11 | Confirmación explícita del líder del proyecto (Ronda 34, Decisión 168 en `CONTEXT §14`, actualización de `CONTEXT §4` y `architecture §8.3` / `§13`) |
| 2026-12-27 | Implementación completa (`Estado: Implementada`, `ENG-300` a `ENG-305` en `Hecho`): `packages/shared`, migración `20261227200000_spec25_weekly_summary_deliveries` (`38` modelos / `37` tenant), plantilla `'guardian-weekly-summary'` + RFC 8058 + HMAC, `WeeklySummaryService`, cron escalonado, endpoint público de baja, UI en `/inicio`, `/alumnos/[id]`, `/alumnos` y `/baja-resumen`, pruebas PG18 + Mailpit, Playwright E2E + `axe` `wcag22aa`, Worker `848.1 KiB` gzip, guardrails `0` errores y `manual-profesora.md` §14 | Pendiente validación manual en correo real (Gmail/Outlook) y dispositivos reales (`Safari iOS`, `Android Chrome 360 px`, escritorio docente `1280 px`) para pasar a `Verificada` |
