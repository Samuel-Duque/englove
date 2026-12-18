# Plan de implementación — Correos amigables y dinámicos de registro y bienvenida

> [!NOTE]
> **Estado: Implementado en `work/desarrollo` (2026-12-17).**
> Imágenes estáticas optimizadas en `apps/web/public/email/` (`signup-received-fox.jpg` y `account-approved-fox.jpg`), exclusión en Serwist (`email/**`), layout accesible en `apps/api/src/mail/email-layout.ts`, plantillas `signup-received` y `approved` actualizadas y propagación de `studentName`, `groupName`, `webBaseUrl` e `idempotencyKey`. Pendiente únicamente la validación visual en Mailpit/clientes reales tras despliegue.

## 1. Ficha técnica y referencias

| Campo | Detalle |
| --- | --- |
| **Estado del plan** | Implementado en `work/desarrollo` |
| **Rama objetivo** | `work/desarrollo` |
| **Plantillas en alcance** | `signup-received` («Ya casi estás adentro») y `approved` (bienvenida tras aprobación docente con mención amigable del grupo asignado) |
| **Formato multimedia acordado** | **Solo imagen estática (`PNG` o `JPG`); sin `GIF`, `SVG`, `WebP`, `AVIF` ni `base64` inline** |
| **Aplicaciones involucradas** | Backend NestJS (`apps/api/src/mail/`, `apps/api/src/auth/`, `apps/api/src/students/`) y Hosting estático de assets en Frontend (`apps/web/public/email/`, `apps/web/vite.config.ts`) |
| **Referencias de autoridad** | [CONTEXT.md §4, §8, §9, §14 (decisiones 33, 35, 49, 73, 134, 149, 150 y 154) y §16](../.agents/CONTEXT.md), [architecture-overview.md §7.1, §7.4 y §8.5](./architecture-overview.md), [SPEC-01-scaffold.md (RF-15, RF-16 y §5)](../specs/SPEC-01-scaffold.md), [SPEC-02-identidad-y-sesion.md (RF-6, RF-7, RF-10)](../specs/SPEC-02-identidad-y-sesion.md) |

---

## 2. Diagnóstico del estado actual

### 2.1 Infraestructura de envío y plantillas

- **Transporte (`apps/api/src/mail/mail.service.ts`):**
  - `MailService` utiliza el SDK de **Resend** (`resend: ^4.1.2`) en `staging`/producción con el remitente `MAIL_FROM` (por defecto `notificaciones@upwardenglish.app`) y soporte de `idempotencyKey`.
  - En `APP_ENV === 'local'` (o sin `RESEND_API_KEY`) utiliza `sendSmtpLocal()` para entregar los correos a **Mailpit** (`SMTP_HOST=localhost`, `SMTP_PORT=1025`) o hacer fallback a log seguro sin PII.
- **Renderizado (`apps/api/src/mail/templates.ts`):**
  - `renderTemplate(template, variables)` gestiona las 8 plantillas canónicas (`MailTemplate`) y exporta `escapeHtml()`.
  - Actualmente el HTML generado es mínimo, sin tarjeta visual, sin estilos inline, sin atributos de accesibilidad (`lang`, `dir`, `<title>`, `role="presentation"`), sin imágenes y sin personalización con el nombre del estudiante o su grupo asignado.

### 2.2 Disparadores exactos del flujo de registro y bienvenida

| Plantilla | Ubicación exacta | Datos disponibles hoy | Datos que recibe actualmente la plantilla |
| --- | --- | --- | --- |
| `signup-received` | `apps/api/src/auth/auth.service.ts` (`AuthService.signup`, líneas 669–673) | `dto.name.trim()`, `ageSegment` (`kids` / `teens`), `this.webBaseUrl`, ID del usuario creado | `{}` (objeto vacío) |
| `approved` | `apps/api/src/students/student-group-transfer.service.ts` (`StudentGroupTransferService.approveStudent`, líneas 90–160) | `student.user.name` (cargado en línea 55), `nextAgeSegment`, `group.name` (ya consultado dentro de la transacción en líneas 92–94 vía `groupDelegate.findFirst`), `this.webBaseUrl` | `{ loginUrl: `${this.webBaseUrl}/login` }` |

> [!NOTE]
> Como `approveStudent` ya consulta el registro completo de `group` en la línea 92 dentro de la transacción, propagar `group.name` hacia el correo de bienvenida requiere **cero consultas adicionales a PostgreSQL**.

### 2.3 Flujos cercanos que NO deben alterarse

- **`signup-existing-account` (`AuthService.signup`, líneas 615–623 y 658–665):** debe conservar su comportamiento anti-enumeración (`SPEC-02 RF-7`), sin revelar nombre del estudiante, grupo ni organización si alguien intenta registrarse con un correo ya existente.
- **Inicio de sesión con Google (`apps/api/src/auth/google-oauth.service.ts`, `SPEC-13`, decisión 154):** solo autentica cuentas `teacher` o `student` ya aprobadas (`ApprovalStatus.approved`); no crea cuentas ni envía correos de registro.
- **Las otras 6 plantillas de `MailTemplate`:** permanecen sin cambios funcionales en esta etapa; en particular, `grading-notification` debe seguir cumpliendo estrictamente `SPEC-01 RF-15` (cero notas, puntajes, respuestas, feedback ni audio).

---

## 3. Insumos pendientes y definiciones abiertas (Plan abierto)

### 3.1 Imágenes estáticas requeridas (sin GIF)

| Asset sugerido | Uso | Dimensiones recomendadas | Formato obligatorio | Peso máximo sugerido |
| --- | --- | --- | --- | --- |
| `apps/web/public/email/logo-upward.png` *(opcional si el banner incluye marca)* | Cabecera superior del correo | `320 × 80 px` (@2x para mostrarse a `160 × 40 px`) | **PNG** estático | `< 25 KiB` |
| `apps/web/public/email/signup-received-hero.png` *(o `.jpg`)* | Ilustración amigable de «Ya casi estás adentro» / solicitud recibida | `1200 × 600 px` (@2x para mostrarse a `max-width: 560px`, relación `2:1`) | **PNG o JPG** estático (**NO GIF**) | `< 120 KiB` |
| `apps/web/public/email/approved-welcome-hero.png` *(o `.jpg`)* | Ilustración de bienvenida al grupo y a Upward English | `1200 × 600 px` (@2x para mostrarse a `max-width: 560px`, relación `2:1`) | **PNG o JPG** estático (**NO GIF**) | `< 120 KiB` |

**Restricciones de compatibilidad para los diseñadores:**
- **Prohibidos GIF, SVG, WebP y AVIF:** por acuerdo del proyecto no se usarán GIFs, y clientes como Gmail u Outlook bloquean o fallan al renderizar SVG, WebP y AVIF.
- **Prohibido `base64` inline (`data:image/...`):** Gmail y filtros antispam corporativos bloquean imágenes embebidas en base64.
- **Legibilidad en modo oscuro:** evitar textos oscuros flotando sobre fondo transparente en logos o banners; preferir fondo claro o un contorno suave para que sigan siendo legibles cuando Apple Mail/Outlook inviertan los colores.

### 3.2 Propuesta de estructura y contenido dinámico (sujeta a confirmación)

#### A. Correo al registrarse (`signup-received` — «Ya casi estás adentro»)
- **Asunto propuesto (a convenir):**
  - Opción A (expresiva): `¡Ya casi estás adentro! Recibimos tu solicitud en Upward English`
  - Opción B (conservadora, mantiene texto literal de `SPEC-01 §5`): `Recibimos tu solicitud en Upward English` *(con título principal `<h1>` «¡Ya casi estás adentro, [Nombre]!»)*.
- **Preheader (`< 90` caracteres):** `Tu profesora revisará tu solicitud muy pronto para darte acceso.`
- **Cuerpo dinámico y visual:**
  1. Cabecera con logo/marca **Upward English**.
  2. Imagen estática amigable (`signup-received-hero.png`).
  3. Saludo personalizado (p. ej. *«¡Hola, [Nombre]! Ya casi estás adentro»* — con fallback limpio *«¡Hola! Ya casi estás adentro»* si no llega nombre).
  4. Mensaje cercano explicando que la solicitud fue recibida y que su profesora la revisará muy pronto.
  5. **Bloque visual de progreso en 3 pasos** (renderizado en tabla HTML accesible, sin imágenes dependientes):
     - `1. Solicitud enviada` (completado)
     - `2. Tu profesora revisa tu solicitud` (en espera)
     - `3. ¡Empiezas a aprender inglés jugando!` (próximo paso)
  6. Cierre tranquilizador indicando que recibirá otro correo en cuanto su cuenta quede habilitada.

#### B. Correo de bienvenida tras aprobación docente (`approved`)
- **Asunto propuesto (a convenir):**
  - Opción A (expresiva): `¡Bienvenido a Upward English! Tu cuenta ya fue aprobada`
  - Opción B (conservadora, mantiene texto literal de `SPEC-01 §5`): `Tu cuenta de Upward English fue aprobada` *(con título principal `<h1>` «¡Te damos la bienvenida a Upward English, [Nombre]!»)*.
- **Preheader (`< 90` caracteres):** `Tu profesora ya aprobó tu cuenta. ¡Entra y conoce a tu grupo!`
- **Cuerpo dinámico y visual:**
  1. Cabecera con logo/marca **Upward English**.
  2. Imagen estática de bienvenida (`approved-welcome-hero.png`).
  3. Saludo personalizado: *«¡Hola, [Nombre]! Tu cuenta ya fue aprobada»*.
  4. **Tarjeta destacada únicamente con el grupo asignado** (sin nivel CEFR ni datos adicionales):
     - Con `groupName` disponible: *«¡Felicitaciones! Ahora vas a participar con varios compañeros en el grupo **[Nombre del grupo]**»*.
     - Fallback seguro si `groupName` faltara: *«¡Felicitaciones! Ahora vas a participar con tus compañeros en Upward English»*.
  5. Botón principal de acción (CTA) de alto contraste y área táctil amplia (`>= 44px` alto): **«Entrar a Upward English»** enlazando a `${loginUrl}`.
  6. Nota breve indicando que puede entrar con el correo y contraseña que eligió al registrarse (o con Google si coincide con su correo autorizado).

### 3.3 Lista de puntos abiertos antes de implementar

- [ ] **Imágenes finales:** recibir archivos `.png`/`.jpg` definitivos para cabecera/ilustraciones.
- [ ] **Asuntos definitivos:** confirmar si se usan los asuntos nuevos o se conservan los literales de `SPEC-01 §5` (de cambiar, registrar la enmienda menor en `specs/SPEC-01-scaffold.md`).
- [ ] **Formato del nombre en el saludo:** definir si se muestra el primer nombre (`Sofía`) o el nombre completo registrado (`Sofía Gómez`).
- [ ] **Tono según edad (`kids` vs. `teens`):** confirmar si basta un único texto amigable apto para 7–14 años o si se desea variar sutilmente una frase según `ageSegment` (manteniendo las mismas imágenes).
- [ ] **Identidad cromática de los correos:** confirmar uso de la paleta cálida de Upward English (`#FFF9EC`, `#FFCA3A`, `#C6470B`, `#B9251D`, `#2B150A`).

---

## 4. Mapa completo de integración

### 4.1 Alojamiento público de imágenes y protección del Service Worker (`apps/web`)

1. **Ubicación en `apps/web/public/email/` (NO en Cloudflare R2):**
   - Por invariante de seguridad (`G-B10`), el bucket de Cloudflare R2 es estrictamente privado en el piloto (`R2_PUBLIC_URL` vacío). Las URLs prefirmadas de R2 caducan y no sirven para correos que un alumno o acudiente puede abrir días o semanas después.
   - Al alojar las imágenes estáticas en `apps/web/public/email/`, quedan servidas por el origen público configurado (`${WEB_BASE_URL}/email/...`, en producción `https://upwardenglish.app/email/...`).
2. **Exclusión obligatoria en Serwist (`apps/web/vite.config.ts`):**
   - Actualmente `apps/web/vite.config.ts` (líneas 75–84) define `globPatterns: ["**/*.{js,css,ico,png,woff2,webmanifest}"]` y en `globIgnores` excluye `"landing/**"`, **pero aún no excluye `"email/**"`**.
   - **Acción indispensable al implementar:** añadir `"email/**"` a `globIgnores` en `apps/web/vite.config.ts` para evitar que el Service Worker precachee las imágenes de correo en todas las tablets escolares y para preservar el presupuesto `QA-03` (`dist/client/sw.js < 100 KiB`) y el límite del Worker (`< 3 MiB` gzip).
3. **Acceso público sin autenticación (`apps/web/src/proxy.ts`):**
   - `proxy.ts` (líneas 66–77) permite el paso sin sesión ni redirección de cualquier archivo `.png`, `.jpg` o `.jpeg`. Esto garantiza que los proxies de imágenes de Gmail, Apple Mail y Outlook obtengan `200 OK` sin cookies.
4. **Sincronización en despliegue (`.github/workflows/ci.yml`):**
   - El job `staging-deploy` publica Render (API) y Cloudflare Worker (Web + `ASSETS`) desde el mismo commit SHA. Por ello las imágenes deben existir en `apps/web/public/email/` en el mismo despliegue (o haberse publicado antes), y todas las etiquetas `<img>` llevarán `alt` descriptivo por si un cliente bloquea imágenes o consulta durante la ventana de despliegue.

### 4.2 Propagación de variables dinámicas desde la API (`apps/api`)

1. **`AuthService.signup` (`apps/api/src/auth/auth.service.ts`, líneas 630–673):**
   - Capturar el ID del usuario creado dentro de `$transaction` (o usar el correo normalizado/timestamp acotado si no se expone fuera) para construir una clave de idempotencia estable en Resend: `idempotencyKey: `signup-received/${createdUserId}``.
   - Pasar en `variables`:
     - `studentName: dto.name.trim()`
     - `ageSegment` *(si se decide adaptar el copy entre `kids` y `teens`)*
     - `webBaseUrl: this.webBaseUrl`
2. **`StudentGroupTransferService.approveStudent` (`apps/api/src/students/student-group-transfer.service.ts`, líneas 90–160):**
   - Hacer que `await this.prisma.$transaction(...)` retorne `{ groupName: group.name }` usando el objeto `group` ya consultado en las líneas 92–94 (sin consultas extra).
   - En la llamada `this.mailService.sendMail(...)` (líneas 155–159), pasar:
     - `template: 'approved'`
     - `to: student.user.email`
     - `variables: { loginUrl: `${this.webBaseUrl}/login`, studentName: student.user.name, groupName: txResult.groupName, webBaseUrl: this.webBaseUrl }`
     - `idempotencyKey: `approved/${student.id}`` *(evita reenvíos duplicados ante reintentos de red de Resend dentro de 24 h; además `approveStudent` sigue rechazando re-aprobaciones con `409 STUDENT_NOT_PENDING`)*.
3. **Compatibilidad con mocks y callers existentes:**
   - **Hallazgo importante en `apps/api/test/auth.spec.ts` (líneas 1063–1068):** el mock de `group.findFirst` en la prueba actual de `approveStudent` devuelve `{ id: groupId, organization_id: orgId, archived_at: null }` **sin `name`**.
   - Por seguridad defensiva en runtime y tests:
     1. `renderTemplate` debe tratar `studentName` y `groupName` como opcionales (validando `typeof v === 'string' && v.trim().length > 0`), mostrando un texto genérico elegante cuando falten y **jamás** imprimiendo `"undefined"` o `"null"`.
     2. Actualizar el mock en `apps/api/test/auth.spec.ts` para incluir `name` del grupo y afirmar que `sendMail` recibe `studentName`, `groupName` y `webBaseUrl`.

### 4.3 Motor de plantillas, compatibilidad de clientes y accesibilidad (`apps/api/src/mail/`)

1. **Arquitectura sin dependencias nuevas (recomendada):**
   - Crear un módulo auxiliar puro `apps/api/src/mail/email-layout.ts` (sin librerías externas pesadas) para mantener limpio `pnpm audit --prod`, el presupuesto de 512 MB de Render Free y cero impacto en `apps/api/Dockerfile`.
   - Exponer helpers tipados sin `any` ni aserciones prohibidas (`G-C09`):
     - `normalizeWebBaseUrl(raw?: unknown): string` (valida URL absoluta `http(s)://`, fallback seguro a `process.env.WEB_BASE_URL` o `https://upwardenglish.app`, sin barra final duplicada).
     - `extractDisplayName(raw?: unknown): string | null` (limpia espacios y permite mostrar primer nombre o nombre completo según se defina).
     - `renderEmailLayout(options)` para envolver `signup-received` y `approved` en una estructura común responsiva.
2. **Maquetación compatible con Gmail, Outlook, Apple Mail y clientes móviles:**
   - Layout de **columna única centrada (`max-width: 600px`)** basado en `<table>` y estilos **100 % CSS inline** (sin `flexbox`, `grid`, `<script>`, ni clases CSS críticas que Gmail o clientes viejos eliminen).
   - Imágenes estáticas declaradas con atributos HTML `width`, `alt`, `border="0"` y estilo inline `display: block; width: 100%; max-width: 560px; height: auto; border-radius: 12px;` (sin distorsión en móvil ni desbordamiento en Outlook escritorio).
   - Botón CTA construido con tabla/enlace sólido (*padding* generoso, `min-height >= 44px`, `font-size: 16px`, `font-weight: bold`, bordes redondeados y color de alto contraste) para que sea cómodo al tacto en móvil.
   - **Preheader oculto** (`display:none; max-height:0; overflow:hidden; ...`) de menos de 90 caracteres para mejorar la vista previa en bandeja de entrada sin ensuciar el diseño abierto.
3. **Reglas obligatorias de accesibilidad (`email-best-practices`):**
   - `lang="es-CO"` y `dir="ltr"` en `<html>` **y duplicados** en el contenedor raíz `<div>` o `<table>` directo dentro de `<body>` (muchos clientes webmail eliminan los atributos de `<html>`).
   - Etiqueta `<title>` en `<head>` con el asunto específico del correo (nunca genérico ni solo el nombre de la marca).
   - `role="presentation"` (o `role="none"`) en **todas** las tablas usadas para maquetación visual (`cellpadding="0" cellspacing="0" border="0"`), evitando que lectores de pantalla anuncien «tabla, fila 1 de N».
   - Un único `<h1>` principal y jerarquía ordenada (`<h1>` → `<h2>`), sin saltos ni párrafos en negrita simulando encabezados.
   - Texto alternativo (`alt`) descriptivo en imágenes informativas/ilustraciones (y si una imagen fuera puramente decorativa, `alt=""`; **nunca** una imagen dentro de un `<a>` con `alt=""`).
   - Enlaces con texto descriptivo del destino (*«Entrar a Upward English»*, nunca «haz clic aquí» ni URLs crudas como único texto visible).
   - Contraste mínimo **4.5:1** en texto normal y **3:1** en títulos grandes, comprobado también bajo inversión automática de **modo oscuro**.
   - Mantener siempre la versión **`text`** (texto plano) completa, en español y sincronizada con el HTML (incluyendo el saludo, el mensaje amigable del grupo asignado y la URL de acceso).

### 4.4 Seguridad, privacidad y transporte (`mail.service.ts` y entregabilidad)

- **Prevención de XSS / inyección HTML:** toda variable dinámica (`studentName`, `groupName`, `loginUrl`, `imageUrl`) debe pasar por `escapeHtml()` antes de entrar al HTML y validar que las URLs comiencen por `http://` o `https://`.
- **Prevención de inyección de cabeceras SMTP:** sanear saltos `\r` y `\n` en `subject` y validar nombres antes de emitir cabeceras.
- **Privacidad sin PII en logs (`G-C10`, `SPEC-01 RF-16`):** `MailService` y `renderTemplate` jamás registran correo electrónico, nombre del alumno, grupo asignado ni cuerpo HTML en `Logger` ni en Sentry.
- **Detalle técnico en transporte local Mailpit (`apps/api/src/mail/mail.service.ts`, líneas 114–136):**
  - El cliente SMTP artesanal `sendSmtpLocal()` escribe actualmente `Subject: ${params.subject}` en bruto sin codificación RFC 2047 (`=?UTF-8?B?...?=`) ni *dot-stuffing* SMTP (`^\.` → `..`). Al introducir signos `¡` o tildes en el asunto y HTML multilínea más rico, conviene ajustar `sendSmtpLocal()` para codificar el `Subject` en UTF-8 Base64 y proteger líneas que empiecen por punto, evitando asuntos corruptos en Mailpit local.
  - En `staging`/producción, **Resend** se encarga automáticamente de la codificación MIME/UTF-8.
- **Entregabilidad en producción (`Resend`):**
  - Mantener equilibrio sano entre texto y una o dos imágenes (evitar correos formados solo por una gran imagen, que disparan filtros de spam).
  - Respetar el dominio verificado en `MAIL_FROM` (`notificaciones@upwardenglish.app`) con SPF/DKIM/DMARC vigentes.
  - Recordar la regla de Resend (`resend` skill): en entornos reales o pruebas contra la API de Resend, **jamás** enviar correos de prueba a direcciones inventadas en Gmail/Outlook (rebote daña la reputación); usar únicamente Mailpit en local o `delivered@resend.dev` / buzones reales controlados del equipo.

### 4.5 Compuerta SDD (`specs/SPEC-01-scaffold.md`)

- `SPEC-01 §5` documenta actualmente la tabla de las 8 plantillas con sus entradas y asuntos mínimos (`signup-received`: «Recibimos tu solicitud en Upward English»; `approved`: «Tu cuenta de Upward English fue aprobada»).
- Si en la definición final de textos se cambia el asunto literal o se formalizan las nuevas entradas (`studentName`, `groupName`), se deberá registrar esa actualización menor en el registro de cambios de `specs/SPEC-01-scaffold.md` antes o en conjunto con la implementación.

---

## 5. Fases paso a paso de ejecución (una vez recibidos los diseños)

1. **Fase 1 — Cierre de diseño y textos:** recibir los archivos PNG/JPG estáticos (sin GIF), confirmar asuntos, formato de nombre (`primer nombre` vs. `nombre completo`) y textos finales.
2. **Fase 2 — Incorporación de imágenes públicas:** guardar los archivos optimizados en `apps/web/public/email/` y agregar `"email/**"` a `globIgnores` en `apps/web/vite.config.ts`.
3. **Fase 3 — Layout accesible y plantillas:** crear `apps/api/src/mail/email-layout.ts` y actualizar `signup-received` y `approved` en `apps/api/src/mail/templates.ts` (HTML tabular inline + versión texto plano + escape HTML + fallbacks).
4. **Fase 4 — Propagación en servicios API:** actualizar `AuthService.signup` (`studentName`, `webBaseUrl`, `idempotencyKey`), `StudentGroupTransferService.approveStudent` (`studentName`, `groupName`, `webBaseUrl`, `idempotencyKey`) y revisar la codificación UTF-8 de `Subject` en `sendSmtpLocal()` de `apps/api/src/mail/mail.service.ts`.
5. **Fase 5 — Alineación de especificación y pruebas:** actualizar `SPEC-01 §5` si cambian asuntos/entradas y ampliar las suites unitarias de API y Web.
6. **Fase 6 — Validación de no regresión y pruebas en clientes reales:** correr todo el pipeline local (`guardrails`, `lint`, `typecheck`, `build`, `test`), revisar en Mailpit y validar renderizado en Gmail/Apple Mail/Outlook tras despliegue.

---

## 6. Estrategia de pruebas y verificación de no regresión

### 6.1 Pruebas unitarias de plantillas y servicio de correo (`apps/api/test/mail.spec.ts`)

Ampliar y ejecutar `apps/api/test/mail.spec.ts` verificando tanto los requisitos nuevos como la no regresión de las 8 plantillas:

1. **No regresión de las 8 plantillas (`RF-15`):**
   - Confirmar que las 8 plantillas canónicas (`signup-received`, `signup-existing-account`, `approved`, `password-reset`, `email-change-otp`, `email-changed`, `grading-notification`, `teacher-pending-summary`) siguen devolviendo `subject`, `html` y `text` no vacíos en español.
   - Confirmar que `grading-notification` mantiene su test estricto de privacidad (sin `score`, `feedback`, respuestas ni audio).
2. **Casos nuevos para `signup-received`:**
   - Renderizado personalizado con `studentName` y `webBaseUrl`: contiene el saludo, el mensaje de espera («ya casi estás adentro» / texto aprobado), los pasos siguientes, `lang="es-CO"`, `dir="ltr"` en `<html>` y en el cuerpo, `<title>`, `role="presentation"`, `alt` descriptivo no vacío y URL absoluta `https://.../email/...`.
   - **Aserción anti-GIF:** comprobar explícitamente que el HTML resultante **no referencia `.gif`** ni rutas relativas de imagen sin dominio.
   - **Fallback defensivo:** al llamar con `variables: {}`, comprobar que el texto y el HTML no contienen `"undefined"` ni `"null"`.
   - **Anti-XSS:** pasar `studentName: '<script>alert("xss")</script>'` y verificar que queda escapado con `escapeHtml`.
   - **Versión texto plano:** comprobar que `text` comunica el mismo mensaje que el HTML sin etiquetas crudas.
3. **Casos nuevos para `approved`:**
   - Renderizado con `studentName`, `groupName` (`"Exploradores A1"`), `loginUrl` y `webBaseUrl`: verifica saludo, mensaje amigable del grupo asignado (solo grupo, sin nivel ni información extra no pedida), botón/enlace a `loginUrl`, imagen estática con URL absoluta (sin `.gif`), atributos de accesibilidad y `text` coherente.
   - **Fallback defensivo:** al omitir `groupName` o `studentName`, comprobar mensaje alternativo amigable sin `"undefined"` ni `"null"`.
   - **Anti-XSS:** inyectar etiquetas HTML en `studentName` y `groupName` y confirmar escapado completo.
4. **Transporte y privacidad (`RF-16`, `G-C10`):**
   - Verificar que `MailService.sendMail` en modo `local` sigue devolviendo `logged`/`accepted`, preservando `idempotencyKey` y sin imprimir datos personales en logs.

### 6.2 Pruebas unitarias y de integración de flujos de registro y aprobación (`apps/api`)

```bash
pnpm --filter @upward-english/api test
```

Verificaciones específicas en `apps/api/test/auth.spec.ts` y suites relacionadas:
- **`AuthService.signup` (`auth.spec.ts`):**
  - Confirmar que un registro exitoso envía `template: 'signup-received'` con `studentName`, `webBaseUrl` e `idempotencyKey`.
  - Confirmar que un registro con correo duplicado **sigue** devolviendo `201` uniforme y enviando `signup-existing-account` sin filtrar datos personales (`SPEC-02 RF-7`).
- **`StudentGroupTransferService.approveStudent` (`auth.spec.ts`):**
  - Actualizar el mock de `group.findFirst` para incluir `name` y verificar que `approveStudent` envía `template: 'approved'` con `loginUrl`, `studentName`, `groupName`, `webBaseUrl` e `idempotencyKey`.
  - Confirmar que aprobar un estudiante ya aprobado sigue lanzando `409 STUDENT_NOT_PENDING` sin reenviar correos (`SPEC-02 RF-10`).
  - Confirmar que `rejectStudent` sigue eliminando cuenta sin enviar correo (`RF-10`).
- Confirmar cero regresiones en `students-admin.spec.ts`, `spec-13-google-oauth.postgres.spec.ts`, `wp02-security-regression.postgres.spec.ts`, `reviews.spec.ts` y `e2e-review-and-feedback-flow.spec.ts`.

### 6.3 Pruebas de no regresión en frontend y PWA (`apps/web`)

```bash
pnpm --filter @upward-english/web build
pnpm --filter @upward-english/web test
node scripts/check-worker-size.mjs
```

- Ampliar `apps/web/test/service-worker-build.spec.ts` para verificar que `dist/client/sw.js` **no contiene entradas de `email/`** en su manifiesto de precaché y permanece `< 100 KiB` (`QA-03`).
- Ampliar `apps/web/test/proxy-routing.spec.ts` para verificar que las URLs públicas `/email/<archivo>.png` (o `.jpg`) pasan por `proxy.ts` sin redirigir a `/login`.
- Verificar que `node scripts/check-worker-size.mjs` sigue por debajo de `3 MiB` gzip.

### 6.4 Compuertas generales del repositorio

```bash
pnpm guardrails
pnpm lint
pnpm typecheck
pnpm test
```

Verificar cero `any`, `@ts-ignore` o aserciones inseguras (`G-C09`), cero PII en logs (`G-C10`) y cumplimiento total de las invariantes del proyecto.

### 6.5 Pruebas visuales en Mailpit, accesibilidad y clientes reales

1. **Mailpit local (flujo E2E manual):**
   - Registrar un alumno desde `/registro` → inspeccionar el correo `signup-received` en Mailpit (asunto UTF-8 limpio, texto plano, HTML responsivo en escritorio y móvil).
   - Aprobar el alumno desde `/alumnos` asignándole un grupo real → inspeccionar el correo `approved` en Mailpit comprobando el nombre del estudiante, la frase amigable del grupo asignado y el enlace de ingreso.
2. **Auditoría de accesibilidad de correo:**
   - Verificar contraste `>= 4.5:1` con WebAIM Contrast Checker.
   - Validar el HTML generado con Parcel Accessibility Checker y lectura de prueba en lector de pantalla (VoiceOver/NVDA).
3. **Prueba en clientes reales tras despliegue (`https://upwardenglish.app/email/...`):**
   - Probar con buzones reales controlados en **Gmail web**, **Gmail Android/iOS**, **Apple Mail** y **Outlook** en:
     - Modo claro y **modo oscuro**.
     - Estado con imágenes bloqueadas por defecto (verificando que el `alt` y el texto del correo siguen comunicando todo con claridad).
     - Enlace CTA tocable en pantalla móvil y llegada a bandeja principal (no spam).

---

## 7. Recomendaciones

1. **Saludar por el primer nombre (p. ej. «¡Hola, Sofía!»):** resulta más cercano y natural para niños y adolescentes de 7 a 14 años, y evita mostrar nombres completos innecesariamente en vistas previas de correo o dispositivos compartidos.
2. **Mantener un estilo gráfico transversal para 7–14 años:** crear una sola pareja de ilustraciones estáticas cálidas estilo aventura/aprendizaje (en sintonía con la landing) evita duplicar diseño por edad y funciona tanto para Kids (7–10) como para Teens (11–14) sin infantilizar a los mayores; si se quiere diferenciar por edad, basta ajustar sutilmente una línea del texto.
3. **Verificar el nombre visible en `MAIL_FROM`:** comprobar que en Render la variable `MAIL_FROM` esté configurada como `Upward English <notificaciones@upwardenglish.app>` y no solo como dirección cruda; esto mejora el reconocimiento por parte de familias/estudiantes y reduce la probabilidad de carpeta de spam.
4. **Incluir una orientación breve si tienen dudas (y revisar `reply-to`):** en procesos escolares es frecuente que padres o alumnos respondan al correo de «Ya casi estás adentro» preguntando cuánto falta; añadir al pie una línea indicando cómo comunicarse con su profesora (y valorar un `replyTo` atendido en `MailService` a futuro) evita respuestas perdidas.
5. **No poner texto esencial ni botones dentro de la imagen:** mantener el título, el nombre del grupo y el botón «Entrar a Upward English» en HTML real garantiza accesibilidad para lectores de pantalla, buena relación texto/imagen frente a filtros antispam y lectura completa incluso cuando el cliente bloquea imágenes.
6. **Reutilizar el nuevo `email-layout.ts` en una Fase 2 para las demás plantillas:** una vez validado el diseño en `signup-received` y `approved`, aplicar el mismo marco visual a `password-reset`, `email-change-otp`, `grading-notification` (conservando estrictamente `RF-15` sin nota ni feedback) y `teacher-pending-summary` dará coherencia total a toda la comunicación de la plataforma.
7. **Actualizar `resend` SDK solo si se añaden webhooks a futuro:** la versión actual (`resend: ^4.1.2`) soporta envío transaccional e `idempotencyKey` sin problema; únicamente si más adelante se desea recibir eventos de rebote o quejas (`webhooks.verify()`), convendrá actualizar `resend` a `>= 6.14.0` en una tarea separada.
