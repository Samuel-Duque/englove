# Pendientes para el líder de Upward English

**Actualizado el 1 de diciembre de 2026.** Staging está desplegado y el recorrido manual del smoke funcional (`ENG-130`) en navegador pasó en sus cinco pasos con cuentas de prueba de profesora y alumno. Queda pendiente la ejecución automatizada de los tres flujos contra staging en CI para cerrar `ENG-130`, junto con las pruebas en tabletas reales y la corrida de carga.

## Estado confirmado

- [x] **Ramas e integración (`ENG-001`).** `master` y `develop` están protegidas. `UI-2` se integró a `develop` y el contenido llegó a `master`. [PR #2](https://github.com/Samuel-Duque/englove/pull/2) · [PR #7](https://github.com/Samuel-Duque/englove/pull/7)
- [x] **Re-verificación de estadísticas.** La regresión `NEG-01` se verificó en CI tras integrar `UI-2`. `SPEC-08` figura como Verificada en su ficha y en el índice. [CI de develop](https://github.com/Samuel-Duque/englove/actions/runs/45916697327) · [SPEC-08](../specs/SPEC-08-estadisticas.md) · [Índice](../specs/README.md)
- [x] **Despliegue de staging.** El entorno `staging` de GitHub está configurado para publicar desde `master`. La ejecución manual exitosa del 29 de noviembre migró Neon y publicó la API en Render y la web en Cloudflare Workers desde el mismo commit (`68c8c44`). [Entorno de GitHub](https://github.com/Samuel-Duque/englove/deployments/activity_log?environments_filter=staging) · [Evidencia del despliegue](https://github.com/Samuel-Duque/englove/actions/runs/46227991561/job/141240641868)
- [x] **Comprobación pública.** El login cargó con HTTP 200. La API respondió HTTP 200 con `status: ok` después de consultar PostgreSQL. [Login de staging](https://app-staging.upwardenglish.app/login) · [Salud de la API](https://api-staging.upwardenglish.app/health)

El acceso con cuentas, la subida y reproducción de audio en R2 y la entrega de correo vía Resend se verifican en el smoke. Los recursos y las credenciales de producción siguen en `ENG-138`. [Guía de despliegue y mantenimiento](despliegue-staging.md)

## Smoke funcional en staging (`ENG-130`)

**Para iniciar.** Tener disponibles una cuenta de prueba de profesora, una de alumno y un grupo de prueba al que pertenezca el alumno. Usar datos y audios de prueba.

- [x] Entrar con los dos roles y comprobar que cada cuenta llega al portal correspondiente y conserva su sesión al navegar.
- [x] Como profesora, crear una actividad oral (*Speaking*) y asignarla al grupo.
- [x] Como alumno, abrir la actividad, grabar un audio corto y entregarlo.
- [x] Como profesora, reproducir el audio desde la revisión, calificar y devolver feedback.
- [x] Como alumno, confirmar la recepción del correo de calificación, consultar la nota y el feedback y comprobar el nuevo intento si la profesora lo habilitó.

**Al cerrar la sesión.** Registrar el commit desplegado, el resultado de cada paso y la evidencia. Para cualquier fallo, anotar el paso, lo que ocurrió y si bloquea el recorrido. `ENG-130` se cierra cuando los tres flujos pasan en CI contra staging. El job obligatorio actual ejecuta `mocked-ci` y el opcional `fullstack` usa servicios levantados en el runner. [Taskboard](taskboard.md#etapa-11--lanzamiento-hito-h4) · [Workflow actual](../.github/workflows/ci.yml)

**Resultado y evidencia del smoke (1 de diciembre de 2026).** Commit desplegado en staging: `68c8c44` (`https://app-staging.upwardenglish.app/`). Los cinco pasos manuales pasaron sin errores bloqueantes:

1. **Roles y sesión:** Acceso verificado como profesora (`/inicio`, `/grupos`, `/actividades`, `/asignaciones`) y como alumno (`/inicio`, `/progreso`, `/feedback`, `/perfil`), conservando sesión tras recargar la página y cerrando sesión limpiamente hacia `/login`.
2. **Actividad *Speaking* y asignación:** Actividad `Smoke Test Speaking ENG-130` (`Nivel A1`, `120s`, ID `8337684b-dd57-4dc8-81c5-03c12dd02e7d`) creada, publicada (`POST /api/v1/activities/.../publish` `200`) y asignada a `Grupo A1` (ID `7c1ec5bf-3900-4401-a14b-e993ad5d9ae6`, estado `open`).
3. **Grabación y entrega de audio:** Grabación de `17 s` desde el navegador, subida directa a R2 (`POST /api/v1/media/upload-url` `201`, `PUT` R2 `200`, `POST /api/v1/media/.../confirm` `200`) y entrega completada (`POST /api/v1/attempts/.../complete` `200`, estado `pending_review`).
4. **Reproducción desde R2, calificación y feedback:** Audio transcodificado a `_converted.mp4` (`MP4/AAC`) reproducido desde R2 (`HTTP 206`, reproducción activa verificada en `/revision`), calificado con `4,5 / 5,0`, retroalimentación guardada (`POST /api/v1/attempts/.../review` `200`) y nuevo intento habilitado.
5. **Correo, nota, feedback y nuevo intento:** Entrega del correo de calificación vía Resend confirmada en la bandeja del alumno; nota (`4,5 / 5,0`) y feedback visibles en `/inicio`, `/feedback` y `/progreso`; `Intento #2` (`14c7c231-3a13-4448-9007-9051e974f133`) iniciado correctamente (`POST /api/v1/assignments/.../attempts` `201`).

**Observaciones menores no bloqueantes detectadas:**
- En `/asignaciones`, tras crear y redirigir con `?notice=Asignación creada`, el listado conservó el conteo previo hasta recargar manualmente la página.
- En el runner de *Speaking* del alumno (`/actividad/:id`), la tarjeta mostró el texto genérico en lugar de la consigna personalizada configurada en `activity.config.prompt` (la revisión docente sí la mostró).
- En consola se registró bloqueo CSP del beacon de Cloudflare Web Analytics (`static.cloudflareinsights.com/beacon.min.js`) por `script-src 'self' 'unsafe-inline'`.

## Después del primer smoke

- [ ] **Android y iPad (`H2`, `H3` y Etapa 6).** Repetir el recorrido en Chrome de una tablet Android y en Safari de un iPad. Probar micrófono, reproducción, entrega tras perder y recuperar conexión, controles táctiles de los microjuegos y cierre de sesión en un dispositivo compartido. BrowserStack Live o Sauce Labs pueden abrir la URL de staging para una primera revisión de compatibilidad. Confirmar la grabación hablando directamente al micrófono de cada tablet. Registrar modelo, sistema, navegador y resultado.
- [ ] **Carga con `k6`.** Empezar con una corrida corta para validar el escenario y luego simular 20 inicios de sesión en un minuto, 10 audios y consultas del panel cada 30 segundos. Registrar latencia, errores y transcodificación. En un entorno con los recursos previstos para el piloto, comprobar el objetivo de p95 de login de hasta 2,1 segundos y que la transcodificación no agote la memoria. [Simulacro del plan de lanzamiento](pbp-development.md#etapa-11--lanzamiento-del-piloto-context-1211--hito-h4)
- [ ] **Preparación docente (`H1`, `DOC-06`, `ENG-135`).** En paralelo, revisar el manual con la profesora, hacer el onboarding sin asistencia y acordar y cargar el contenido inicial A1–B2. Confirmar que puede crear su primera actividad en menos de diez minutos y que entiende las estadísticas de rendimiento y constancia.
- [ ] **Alertas y respaldo (`ENG-131`, `ENG-132`).** Configurar alertas de errores para el equipo sin datos personales, programar el respaldo semanal de Neon a R2 y ensayar una restauración en staging.
- [ ] **Lanzamiento (`ENG-137` a `ENG-139`).** Revisar la evidencia, tomar la decisión de lanzamiento, completar la preparación de producción y coordinar el registro y aprobación del primer grupo. [Tareas de la Etapa 11](taskboard.md#etapa-11--lanzamiento-hito-h4)

Las mejoras generales se retoman en otra sesión. Como antecedente, la revisión del PR #2 señaló que el conteo de entregas podía quedar incompleto al consultar una sola página de hasta 100 revisiones. [Conversación del PR #2](https://github.com/Samuel-Duque/englove/pull/2)
