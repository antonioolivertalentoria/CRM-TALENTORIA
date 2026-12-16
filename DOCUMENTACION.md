# CRM Talentoría — Documentación técnica

> Versión: agosto 2026 · Producción: https://crm-talentoria.vercel.app
> Pensada para entender el sistema y evaluar su integración con otras aplicaciones de Talentoría.

---

## 1. ¿Qué es?

CRM interno (estilo Monday) para gestionar el proceso completo de capacitaciones:

**Cliente → Capacitación (el "proyecto") → Sesiones**, con materiales, checklist de entregas
post-capacitación, tareas automáticas derivadas del proceso, tareas propias capturadas a mano,
recordatorios diarios por correo y un reporte semanal en PDF para dirección.

Usuarios actuales: el equipo Talentoría (Arianna, Oliver, Eduardo, Carolina, Perla y
Jacqueline —reclutamiento, alta 15-sep-2026). No es multi-tenant: todos los usuarios
autenticados ven y editan todo.

## 2. Stack

| Capa | Tecnología |
|---|---|
| Frontend + backend | **Next.js 16** (App Router, React Server Components + Server Actions) |
| Base de datos y login | **Supabase** (Postgres + Auth, con Row Level Security) |
| Archivos adjuntos | **Supabase Storage** (bucket privado `adjuntos`, URLs firmadas) |
| Estilos | Tailwind CSS v4 (colores de marca: cyan `#00AEEF`, magenta `#E6007E`, navy `#16345F`) |
| PDF | `pdf-lib` (generación del reporte semanal en el servidor) |
| Correo | Resend (recordatorios diarios; dominio verificado: `talentoriacursos.com`) |
| Hosting | Vercel (deploy automático con cada push a `main` del repo GitHub) |

Repos y servicios:
- GitHub: `antonioolivertalentoria/CRM-TALENTORIA` (el código vive en `talentoria-crm/`)
- Supabase: proyecto `djvyfgapaehafauoemvl`
- Vercel: proyecto `crm-talentoria`

## 3. Estructura del código

```
talentoria-crm/
├── src/
│   ├── app/
│   │   ├── (app)/                  # Rutas protegidas (requieren sesión)
│   │   │   ├── page.tsx            # Tablero: capacitaciones por estado + próximas sesiones
│   │   │   ├── clientes/           # Lista (con jerarquía) y detalle de clientes
│   │   │   ├── capacitaciones/[id] # Detalle: sesiones, materiales, checklist, notas
│   │   │   ├── tareas/             # Mis tareas (automáticas + propias) + recordatorios
│   │   │   └── calendario/         # Vista de calendario de sesiones
│   │   ├── api/
│   │   │   ├── recordatorios/      # GET: cron diario que envía correos (Resend)
│   │   │   └── reporte-semanal/    # GET: PDF con las tareas de los próximos 5 días hábiles
│   │   └── login/                  # Login con correo/contraseña (Supabase Auth)
│   ├── components/                 # Componentes cliente (formularios, tablas, chips…)
│   ├── lib/
│   │   ├── actions.ts              # TODAS las escrituras (Server Actions)
│   │   ├── tasks.ts                # Motor de tareas: deriva tareas de las capacitaciones
│   │   ├── constants.ts            # Catálogos (estados, checklist, colores)
│   │   ├── format.ts               # Fechas (ISO, días hábiles, formato es-MX)
│   │   ├── types.ts                # Tipos TypeScript de todas las tablas
│   │   ├── supabase/               # Clientes de Supabase (server con cookies / browser)
│   │   └── demo/                   # Modo demo en memoria (si no hay env de Supabase)
│   └── proxy.ts                    # Protección de rutas (refresca sesión, redirige a /login)
├── supabase/
│   ├── schema.sql                  # Esquema completo inicial
│   └── migration-00X-*.sql         # Migraciones incrementales (se corren en el SQL Editor)
└── scripts/seed-users.mjs          # Alta inicial de usuarios
```

Patrón general: las páginas son **Server Components** que consultan Supabase directamente y
las escrituras pasan por **Server Actions** (`src/lib/actions.ts`) con `revalidatePath` para
refrescar. No hay API REST propia para los datos (solo los 2 endpoints de `api/`).

## 4. Modelo de datos (Postgres / Supabase)

```
clients ──< trainings ──< sessions
   │            └──────< materials ──< material_comments
   └──< clients (subclientes, via parent_id)
custom_tasks ──< task_attachments   (archivos en Supabase Storage)
   │        └──< subtasks             (partes de una tarea, con medidor de avance)
   └── clients (opcional)
profiles (1 por usuario de auth)
facilitators  (catálogo de facilitadores)
time_entries  (tiempo invertido por tarea; task_key referencia lógica)
task_progress ──< task_progress_notes  (tareas empezadas sin cerrar + bitácora)
activity_log  (quién hizo qué; se limpia a 90 días desde el cron)
```

| Tabla | Qué guarda | Campos clave |
|---|---|---|
| `clients` | Empresas cliente | `company`, contacto, RFC/razón social, **`parent_id`** (si es subcliente de un cliente "paraguas" que nos subcontrata, ej. Coparmex → empresa final; `null` = cliente directo o venta al público en general), **`timezone`** (zona de la sede; prellena las sesiones nuevas y rige arranque/entrega de consultoría, migración 019) |
| `trainings` | La capacitación **o el team building** = el proyecto (columna **`kind`**; los team buildings no llevan checklist/materiales/logística) | `client_id`, nombres, `status` (Propuesta/Confirmada/En curso/Finalizada/Cancelada), responsable interno, **`comercial`** (quien vendió; recibe los avisos de cierre), links (Drive, temario, WhatsApp, **informes de encuesta**), y ~19 columnas de **checklist** (`Pendiente`/`Listo`/`No aplica`): mensaje de logística, contenido al facilitador, lista de participantes, envío de manual/constancias/insignias/DC-3, encuesta de participantes, **informe de encuesta**, factura, seguimientos día 20/30, etc. |
| `sessions` | Sesiones de cada capacitación | `training_id`, número, fecha, horario (inicio/cierre, duración calculada) en la hora de la sede con su **`timezone`** (migración 019), **facilitador propio por sesión**, modalidad (Online/Presencial/Híbrida), plataforma, liga, inscritos/asistentes |
| `materials` | Materiales del proyecto (links a Drive) | tipo (PPT, manuales…), quién lo hace (`maker`), quién lo revisa (`reviewer`), estado (Pendiente → En proceso → Por revisar → Listo), fecha límite |
| `material_comments` | Comentarios de revisión | autor, texto |
| `custom_tasks` | Tareas capturadas a mano | título, detalles, para quién (`assignee`), quién la pidió (`requested_by`), `client_id` opcional (`null` = "marca blanca / interno"), **`training_id`** opcional (migración 032: la capacitación o el team building al que pertenece), fecha límite, estado (Pendiente/Completada), **`notify_on_complete`** (correo a quien la pidió al completarse) |
| `task_attachments` | Archivos adjuntos de una tarea propia | `task_id`, `storage_path` (ruta en el bucket), nombre original, tamaño, tipo, quién lo subió, **`category`** (`insumo` = material para trabajar, `entregable` = resultado que se entrega) |
| `subtasks` | Partes de una tarea propia | `task_id`, título, fecha opcional, `done`, `position`; alimentan el medidor de avance ("2 de 5") |
| `facilitators` | Catálogo de facilitadores | nombre, `is_internal` (interno = contenido a 7 días; externo = 14), `active` y **`email`** (para invitarle a los eventos de calendario); se administra en `/facilitadores` |
| `time_entries` | Tiempo invertido por tarea | `task_key` (clave lógica de la tarea, derivada o personal), título, persona, minutos; sobrevive aunque la tarea se complete o borre, para sumar tiempos |
| `task_progress` | Tareas que ya se empezaron pero todavía no se pueden cerrar | `task_key` (la misma clave lógica de `time_entries`), `status` (`En proceso` / `En espera`), `waiting_for` (de qué o de quién depende), quién y cuándo lo actualizó. La tarea se pinta de amarillo y **sigue apareciendo como pendiente**; al completarse de verdad, la app borra su avance |
| `task_progress_notes` | Bitácora de "esto fue lo que hice" | `task_key`, texto, autor y fecha; la última anotación se ve en la fila de la tarea, en el recordatorio diario y en el reporte semanal |
| `activity_log` | Registro de actividad | actor, acción, entidad y resumen legible; el cron diario borra lo de más de 90 días |
| `training_requests` | Peticiones de un team building (gafetes, tarjetas…) | `training_id`, título, responsable, fecha, `done`; las pendientes salen en "Mis tareas" como tipo "Petición" |
| `training_attachments` | Archivos de un team building o de una capacitación y cotización | igual que `task_attachments` pero colgado de `trainings`; bucket "adjuntos", ruta `teambuildings/<id>/` (team building), `capacitaciones/<id>/archivos/` o `capacitaciones/<id>/cotizacion/` (la cotización, que sale junto a Temario y Lista de participantes) |
| `consulting_projects` | Proyecto de consultoría (módulo propio, migración 013) | cliente, fase, líder/equipo/comercial/operaciones, alcance, horas contratadas, reuniones de arranque y entrega (con invitación de calendario) y checklist del Mapa del Proceso |
| `consulting_sessions` | Sesiones libres del proyecto de consultoría (migración 017) | título, fecha, horario, modalidad, quién la lleva, liga/lugar y estado; cada una con fecha y hora manda su invitación de calendario. Arranque y entrega siguen en el proyecto porque de sus fechas cuelgan los plazos del mapa |
| `consulting_milestones` | Hitos del plan de trabajo | responsable, fecha, horas estimadas, estado (Pendiente→En curso→Por revisar→Entregado); "Por revisar" dispara la revisión técnica de Operaciones |
| `consulting_inputs` | Insumos del cliente | fecha acordada y recibido; vencido genera seguimiento al líder y escalamiento al comercial a las 48h |
| `consulting_changes` | Cambios de alcance | en alcance sí/no, estado (En evaluación→Cotizado→Aprobado/Rechazado→Aplicado) y monto de cotización |
| `consulting_attachments` | Archivos del proyecto | insumo/entregable; bucket "adjuntos", ruta `consultoria/<id>/` |
| `recruitment_vacancies` | Vacante = un proceso de reclutamiento (módulo propio, migración 015) | cliente, puesto, fase, reclutador/comercial/operaciones, plazas, sueldo, perfil, medios y presupuesto, las fechas que mueven los relojes (`requisition_at` = inicio de tiempos, autorización del perfil, publicación, terna, ingreso), días de garantía y checklist del Flujo del Proceso |
| `recruitment_candidates` | Base de candidatos de la vacante | contacto y medio, estado del embudo (Prospecto→Entrevistado→Enviado al cliente→Aprobado→Psicometría→Referencias→Contratado, o Rechazado/Descartado), fecha en que el cliente lo entrevistó, resultado de psicometría y referencias |
| `recruitment_attachments` | Archivos del proceso | CV/psicometría/referencias por candidato o documentos de la vacante; bucket "adjuntos", ruta `reclutamiento/<id>/` |
| `profiles` | Perfil por usuario de auth | nombre, correo, `reminder_prefs` (JSON: recordatorios on/off y tipos de tarea) |

Seguridad: **RLS activado en todas las tablas** con política simple: cualquier usuario
autenticado puede leer y escribir todo (`to authenticated using (true)`). No hay roles:
quien tiene usuario ve y edita todas las capacitaciones, clientes, tareas y proyectos,
incluidos los links de los informes de encuesta.

La única puerta que existe es de módulo, no de dato: `src/lib/consulting-access.ts`
(`CONSULTING_OPEN_TO_ALL = true`, abierto a todo el equipo) y
`src/lib/recruitment-access.ts` (`RECRUITMENT_OPEN_TO_ALL = true` desde el 03-sep-2026).
Hoy los cuatro módulos están abiertos a todo el equipo; las banderas se quedan por si
alguna vez hay que volver a cerrar uno.

### Archivos adjuntos (Supabase Storage)

Bucket **privado** `adjuntos`, con tope de **20 MB por archivo**; los archivos viven en
`tareas/<task_id>/<uuid>-<nombre>`. Detalles importantes del diseño:

- La subida va **directa del navegador a Storage** (con la sesión del usuario, así que aplica
  RLS). No pasa por el servidor porque las Server Actions de Next.js tienen un límite de 1 MB
  de payload. La Server Action solo registra los metadatos en `task_attachments`.
- La descarga usa **URLs firmadas temporales** (1 hora) generadas al momento del clic: sin
  firma, el archivo devuelve error. Nada es público.
- **Liga fija `/tareas/archivo/<id>`** (11-dic-2026): como la URL firmada vence, el correo de
  "Tarea completada" y la lista de completadas usan esta ruta, que no vence, revisa la sesión y
  firma una URL nueva en cada clic. Sin sesión pasa por `/login` y regresa al archivo.
- **Archivos de la capacitación** (migración 032, 15-dic-2026): la ficha (`#archivos`) muestra
  los pedidos ligados con `custom_tasks.training_id` y sus archivos, además de los que se suben
  ahí mismo. El botón «Pedir constancias, DC-3 o gafetes» abre `/tareas?capacitacion=<id>` con
  América, el cliente y la capacitación ya elegidos. Qué archivos cuentan como resultado lo
  decide `taskResults()` en `lib/task-files.ts`. Al borrar una tarea ligada, sus entregables se
  copian a `training_attachments` y se quedan en la ficha.
- Al borrar una tarea o un adjunto, el archivo también se borra del bucket (la cascada de la
  base solo elimina la fila, no el objeto en Storage).
- El plan gratuito de Supabase da **1 GB** de almacenamiento total. Para material pesado
  (videos, PPTs grandes) se sigue usando Google Drive con link.

Las migraciones (`supabase/migration-001…019.sql`) se corren a mano en el SQL Editor del
dashboard de Supabase; todas son aditivas.

### Informes de encuesta de satisfacción (migración 017)

Capacitaciones, consultoría y reclutamiento tienen la misma sección
**"Informes de encuesta de satisfacción"** con dos links de Drive:
`informe_encuesta_url` (el de quienes participaron / los candidatos) e
`informe_encuesta_cliente_url` (el de la encuesta al cliente que contrató).
Son solo links —el archivo vive en Drive— y cualquiera del equipo con usuario
puede consultarlos desde la ficha. El componente compartido es
`src/components/SurveyReports.tsx`.

Consultoría tiene además `documents_url`: una segunda carpeta de Drive, aparte
de la del proyecto, con los formatos y documentos que se usan siempre.

## 5. Motor de tareas (lo más "de negocio" del sistema)

`src/lib/tasks.ts` **no guarda tareas**: las deriva en cada carga a partir del estado de
capacitaciones, sesiones y materiales, según el Proceso de Logística de Capacitaciones.
Completar una tarea actualiza el campo correspondiente (y viceversa). Reglas de fechas:

- Mensaje de logística (WhatsApp): 20 días antes de la 1ª sesión, o de inmediato.
- Contenido/PPT al facilitador: 14 días antes si es externo, 7 si es interno; si no alcanza, mañana.
- Lista de participantes e impresión de manuales (presencial): 7 días antes.
- Encuestas QR y liga de sesión (online): 3 días antes.
- Entregas post-curso (manual, constancias, insignias, DC-3, encuesta, informe de encuesta,
  leads): 2 días **hábiles** después de la última sesión. Factura: el mismo día.
- Seguimientos: día 20 y día 30 naturales.
- **Comercial (migración 018):** aviso de *cierre* 2 días hábiles después de la
  última sesión (confirmar entregables y que la factura exista) y aviso de *fin
  de postventa* el día que se cumplen los 30 días naturales. En consultoría son
  los mismos dos, colgados de la fecha de entrega: cierre a 2 días hábiles y fin
  de postventa a los 20 días. Van a `trainings.comercial` /
  `consulting_projects.comercial` (por omisión `COMMERCIAL_OWNER`, Perla Torres)
  y se cierran con los puntos `cierre_comercial` y `postventa_comercial` del
  checklist.

### Comercial: correo solo del cierre (15-sep-2026)

Comercial recibía correo de todo el proceso: la invitación de calendario de cada
reunión y sesión, y en el recordatorio diario todos los hitos —los suyos y, peor,
todos los pendientes **sin dueño** de los cuatro módulos, porque esos se le mandan
a todo el mundo. Lo que necesita saber es una sola cosa: cuándo terminó el proyecto.
Desde el 15-sep-2026:

- **Invitaciones de calendario:** el comercial de la ficha nunca va como invitado
  (`withoutCommercial` en `src/lib/calendar.ts`). Filtra por correo resuelto, así que
  da igual si entraba como comercial, como responsable o por ser quien creó la sesión.
  Única excepción: `ALWAYS_INVITED` (Antonio, Arianna y Paola) siempre va.
- **Recordatorio diario:** el correo de `COMMERCIAL_OWNER` solo trae sus tareas de
  `cierre_comercial` y `postventa_comercial` (`src/app/api/recordatorios/route.ts`).
  Todo lo demás sigue visible en "Mis tareas", nada más que ya no va por correo —
  incluidas sus tareas de arranque de reclutamiento (factura de anticipo y envío de
  la requisición).
- **Aviso de terminado:** al pasar una capacitación o team building a **Finalizada**
  sale un correo al comercial de esa ficha con el cliente, la última sesión, quién la
  cerró y qué sigue pendiente del checklist de entregas
  (`notifyCommercialTrainingFinished` en `src/lib/actions.ts`). Solo se manda cuando
  el estado *cambia* a Finalizada, no cada vez que se vuelve a tocar.

Las tareas de `custom_tasks` (tipo "Personal") se mezclan en la misma lista, en los
recordatorios por correo y en el reporte semanal.

**Al completarse siguen mostrando sus archivos** (11-dic-2026, pedido del equipo): "Tareas propias
completadas" lista entregables e insumos de cada una, y el correo a quien la pidió trae la liga
de cada entregable (o de todos los archivos, si ninguno se marcó como entregable) y un botón a
`/tareas?completada=<id>`, que abre el historial en esa tarea aunque ya no esté entre las 30
más recientes. El cuerpo del correo está en `src/lib/task-completed-mail.ts`.

### Tareas a medias: "En proceso" y "En espera" (migración 016)

Hay tareas que ya se trabajaron pero no se pueden cerrar porque falta algo de fuera
(el caso típico: no se puede mandar el mensaje de logística porque comercial todavía
no crea el grupo de WhatsApp). Para no tener que elegir entre mentir ("completada")
u olvidar lo hecho ("pendiente" a secas), cualquier tarea —derivada o propia— acepta
un **avance**: se marca 🟡 *En proceso* o ⏸ *En espera de algo*, se apunta qué falta
y se guarda una bitácora fechada de lo que ya se hizo. La tarea se queda en su grupo
de siempre, pintada de amarillo, y el último avance se ve en la fila, en el
recordatorio diario y en el PDF semanal. El chip "🟡 N en proceso" filtra solo esas.
Al completarla de verdad, su avance se borra solo.

### Motor de reclutamiento (src/lib/recruitment-tasks.ts)

Mismo criterio, pero sobre el **Flujo del Proceso de Reclutamiento** (22 pasos). Todos los
plazos cuelgan de `requisition_at` (paso 4, "inicio de tiempos"); los rombos del diagrama son
estados, no tareas:

- Comercial: factura de anticipo y envío de la requisición (inmediato).
- Contacto con el cliente 24h; levantamiento de perfil 48h; envío a autorización el mismo día.
- Autorización del perfil (rombo 8): si el cliente pide cambios, revive la tarea de reagendar.
- Estrategia inmediata, publicación 24h después de la autorización, dashboard el mismo día.
- Filtro de CVs y entrevistas a 3 días de publicar; terna de 3 a 5 a 10 días **hábiles**.
- Por candidato: decisión del cliente 24h, psicometrías 24h, referencias 24h. Psicometría "No
  aprobada" manda al candidato a Rechazado solo (rombo 18).
- Con fecha de ingreso: factura de cobertura (solicitud, envío de Finanzas y confirmación),
  confirmación de contratación, aviso a los demás candidatos (24h) y seguimiento.
- Cierre: correo de término de garantía 1 semana antes de que venza. Si la persona ya no
  continúa, la tarea de **reposición** regresa la vacante a "Publicada" con fecha de hoy,
  conservando candidatos e historial.

El módulo está **abierto a todo el equipo** desde el 03-sep-2026
(`RECRUITMENT_OPEN_TO_ALL = true` en `src/lib/recruitment-access.ts`), igual que consultoría:
todos ven los cuatro módulos y las tareas de reclutamiento se mezclan en "Mis tareas", en el
reporte semanal y en los recordatorios. La bandera se queda por si hay que volver a cerrarlo.

### Zona horaria de la sede (migración 019, 29-sep-2026)

La hora de una sesión se guardaba sola ("09:00") y la invitación salía siempre como hora del
centro. Matamoros (como toda la frontera noreste) cambia de horario al ritmo de Texas: de marzo
a noviembre va una hora adelante. La sesión de NOM-035 de Index Matamoros del 29-sep era a las
9:00 de allá, a la facilitadora le llegó como 9:00 de aquí y llegó una hora tarde.

- **Regla:** la hora se captura como la dice el cliente, en la hora local de la sede.
- **Dónde vive la zona:** `clients.timezone` (la sede; se edita en la ficha del cliente) y
  `sessions.timezone` / `consulting_sessions.timezone` (por sesión, porque un proyecto puede
  tener sedes distintas). Las sesiones nuevas toman la de la sesión anterior o la del cliente; el
  formulario de nueva capacitación la prellena con la del cliente (o la del subcliente elegido).
  Arranque y entrega de consultoría usan la del cliente. Por omisión todo es
  `America/Mexico_City`, que es como el CRM trataba las horas antes.
- **Cambiar la zona de un cliente** mueve también sus sesiones por venir y las que aún no tienen
  fecha (casilla en el formulario, marcada por omisión). Las pasadas no se tocan. Las
  invitaciones ya mandadas hay que reenviarlas con el ✉️.
- **Invitación de calendario:** `DTSTART`/`DTEND` van en UTC, así que Calendar la pone a la hora
  de cada quien y se ajusta sola si alguien viaja a la sede. Si la sede no está en la hora del
  equipo ese día, el título dice "· 09:00 hora de Matamoros" y el correo trae el horario en ambas
  horas con un aviso ámbar. Cambiar la zona de una sesión pregunta si se reenvía el aviso, igual
  que mover fecha u hora.
- **Pantallas:** la tabla de sesiones (capacitaciones y consultoría) tiene columna *Zona*; tablero,
  calendario y team buildings enseñan "🕐 hora de Matamoros · 08:00 en Chihuahua" cuando la sede
  no coincide con la hora del equipo *ese día* (Matamoros en invierno ya no lo enseña).
- El catálogo y las conversiones viven en `src/lib/timezones.ts` (`TEAM_TZ`/`TEAM_PLACE` = la
  hora del equipo); los componentes en `src/components/ZoneTime.tsx`.

### Invitaciones de Google Calendar (src/lib/calendar.ts)

Al crear una capacitación o team building con sesiones fechadas, cada sesión
manda por Resend una invitación de calendario estándar (.ics, METHOD:REQUEST,
con la hora en UTC calculada desde la zona de la sede): Gmail/Google Calendar la agrega al calendario del
invitado con todos los datos. Mover fecha/horario/facilitador manda la
actualización (mismo UID, SEQUENCE creciente) y cancelar o borrar la sesión
(o el proyecto) manda la cancelación (METHOD:CANCEL). Invitados: el equipo
base (ALWAYS_INVITED en calendar.ts: Antonio, Arianna y Paola), quien creó el
proyecto, el responsable interno y el/la facilitador(a) de la sesión,
**menos el comercial de la ficha** (15-sep-2026, ver arriba) —
correos resueltos vía profiles, facilitators.email y el mapa EXTRA_EMAILS
(Carolina, Adrián Hernández). Todo es best-effort: sin RESEND_API_KEY o ante
cualquier error, la acción original no se afecta.

**Las invitaciones no piden confirmación a propósito** (`PARTSTAT=ACCEPTED;
RSVP=FALSE`). El organizador del .ics es `crm@talentoriacursos.com`, un buzón
de solo envío: el dominio no tiene registro MX (Resend solo firma el subdominio
`send.`), o sea que nadie puede escribirle. Cuando los invitados sí podían
responder, Google mandaba el "Sí/No" al organizador, la conexión al puerto 25
expiraba y a quien contestó le llegaba un *Delivery Status Notification*
(primero "Delay" durante 48 h, luego "Failure"). Con RSVP apagado el evento
entra al calendario ya aceptado y no se manda nada de vuelta. Si algún día se
quiere saber quién confirma, primero hay que darle MX y buzón real al dominio.


Las reuniones de arranque y entrega de consultoría y las **sesiones libres del
proyecto** (`consulting_sessions`, migración 017) usan el mismo .ics, con invitados
líder, operaciones, equipo consultor y quien lleva la sesión (el comercial ya no).

**El correo ya no se manda solo (02-sep-2026).** Antes, mover fecha/horario/facilitador
mandaba la invitación en automático y en silencio: si Resend fallaba (p. ej. 429 por su
límite de ~2 correos por segundo al mover varias sesiones seguidas) nadie se enteraba.
Ahora `syncSessionEvent` devuelve `InviteResult` (`{sent, to}` o `{sent:false, reason}`),
reintenta una vez ante 429, y `updateSessionField` ya no envía: regresa `{askInvite}` para
que la tabla de sesiones pregunte "¿Le mando el aviso por correo al equipo?" y enseñe el
resultado (a quién se mandó, o por qué no se pudo). Cada sesión con fecha y hora tiene
además un botón ✉️ para mandar o reenviar el aviso cuando se quiera, y borrar una sesión
pregunta aparte si se avisa la cancelación. Al crear una capacitación, las invitaciones
salen solo si se marca la casilla del formulario.

**Consultoría tampoco manda nada sola (28-sep-2026).** Seguía mandando una invitación por
cada sesión agregada y por cada dato editado (título, liga, modalidad…); el 24-sep, al dar
de alta tres proyectos de NOM-035 con sus sesiones, al equipo le llegaron decenas de correos.
Ahora: agregar o mover una sesión por venir (fecha, horario o quién la lleva) o cancelarla
regresa `{askInvite}` vía `inviteQuestion()` y la sección pregunta igual que capacitaciones;
cada renglón tiene su ✉️ (`sendConsultingSessionInviteAction`); las reuniones de arranque y
entrega se mandan solo con su botón "Mandar invitación al equipo"
(`sendConsultingMeetingInviteAction`); borrar una sesión, un proyecto de consultoría o una
capacitación pregunta si se avisa la cancelación. `syncConsultingMeeting` y
`syncConsultingSessionEvent` ahora devuelven `InviteResult` como `syncSessionEvent`, y las
tres usan `postToResend` (reintento ante 429). **Ninguna fecha pasada manda correo** (`isPast`,
con el "hoy" de México porque Vercel corre en UTC): capturar historial a destiempo ya no
llena buzones. La lista de qué correos manda el CRM vive en el panel 🔔 Recordatorios
(`ReminderSettings`), para que el equipo la consulte.

## 6. Endpoints y procesos automáticos

| Endpoint | Método | Auth | Qué hace |
|---|---|---|---|
| `/api/recordatorios` | GET | Header `Bearer CRON_SECRET` | Cron de Vercel (8:00 am Chihuahua). Un correo por persona con sus tareas vencidas/del día, según sus preferencias. Usa la **service role key** (salta RLS). |
| `/api/reporte-semanal` | GET | Cookie de sesión | Genera el PDF de tareas de los próximos 5 días hábiles (incluye el día actual) + vencidas + sin fecha. Botón en /tareas. |

## 7. Variables de entorno

| Variable | Dónde | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Local + Vercel | URL del proyecto Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Local + Vercel | Llave pública (el acceso real lo controla RLS + auth) |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (+ local solo para scripts) | Solo la usa el cron de recordatorios y `scripts/seed-users.mjs`. **Secreta.** |
| `RESEND_API_KEY` | Vercel | Envío de correos (llave de solo envío) |
| `CRON_SECRET` | Vercel | Protege `/api/recordatorios` |

Sin las env de Supabase, la app arranca en **modo demo** (datos de ejemplo en memoria).

## 8. Autenticación

- Supabase Auth con correo/contraseña (sin registro público: los usuarios se crean con
  `scripts/seed-users.mjs` o desde el dashboard de Supabase).
- Al crearse un usuario en `auth.users`, un trigger crea su fila en `profiles`.
- `src/proxy.ts` protege todas las rutas de `(app)` y refresca la sesión (cookies via `@supabase/ssr`).

## 9. Ideas para la integración con otra aplicación

Opciones ordenadas de menor a mayor esfuerzo:

1. **Compartir el mismo proyecto de Supabase (recomendado como primer paso).**
   La otra app puede usar la misma base y el mismo Auth: un solo login para todo Talentoría.
   Las tablas del CRM ya están en el esquema `public`; la otra app puede usar sus propias
   tablas en el mismo esquema (o uno aparte, ej. `otra_app.*`) sin tocarse entre sí.
   Con esto, "unir" las apps es en gran parte compartir sesión y datos.

2. **Unificación visual ligera:** mantener dos deployments y enlazarlos con un menú común
   (links cruzados). Cero riesgo, cero refactor; se siente como una sola app si comparten
   login (opción 1) y estilos (mismos colores de marca).

3. **Monorepo / una sola app Next.js:** montar el CRM bajo una ruta (ej. `/capacitaciones`)
   y la otra app bajo otra. El CRM ya está encapsulado: sus páginas viven en `src/app/(app)`
   y toda su lógica en `src/lib`; moverlo a un subárbol de rutas es mecánico. Requisitos:
   que la otra app sea Next.js (App Router) o se migre, y unificar el layout/navegación.

4. **Exponer una API:** si la otra app está en otro stack y necesita datos del CRM, lo más
   simple es que consulte Supabase directamente (con la anon key + RLS, o vistas propias);
   el CRM no necesita cambios porque no tiene estado fuera de la base.

Puntos a decidir con el compañero: stack de su app, si comparte Supabase (auth y datos),
quién es "dueño" del layout/navegación, y dominio final (ej. `app.talentoria.com` con rutas
por módulo).

## 10. Operación

- **Deploy:** push a `main` → Vercel construye y publica solo (~2 min).
- **Migraciones:** pegar el SQL de `supabase/migration-00X.sql` en el SQL Editor del
  dashboard y correrlo una vez. Siempre aditivas hasta ahora.
- **Respaldos:** los datos se pueden exportar por REST (hay respaldos JSON locales en
  `backups/`, fuera de git). Supabase también hace backups diarios automáticos (plan free: 7 días).
- **Correr en local:** `npm install && npm run dev` con `.env.local` (ver `.env.example`).
