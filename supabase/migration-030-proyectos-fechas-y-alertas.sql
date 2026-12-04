-- Migración 030: fechas de proyecto y alertas de atraso (04-dic-2026)
--
-- La productividad deja de medirse por tareas y pasa a medirse por
-- proyectos (una capacitación, un team building, un proyecto de
-- consultoría, una vacante, una solicitud de psicometría). Cada proyecto
-- tiene fecha de inicio, fecha estimada de cierre y fecha real de cierre:
--
--  - Capacitación / team building: inicio = primera sesión; cierre
--    estimado = 2 días hábiles después de la última sesión (se calcula
--    solo); se cierra al enviar los entregables y pasa a "En seguimiento".
--  - Consultoría: inicio y cierre estimado se capturan al dar de alta el
--    proyecto; se cierra al enviar los entregables finales.
--  - Reclutamiento: el reclutador captura el cierre estimado; la terna
--    vence 10 días hábiles después de la requisición (se calcula solo);
--    se cierra con "Ingreso confirmado" y de ahí entra en seguimiento.
--  - Psicometría: inicio = requisición; límite de entrega = 5 días
--    hábiles después (se calcula solo); se cierra al entregar el último
--    reporte (la fecha sale de psychometric_people.delivered_at).
--
-- closed_at lo sella el CRM; los proyectos cerrados antes de esta
-- migración se quedan sin fecha y no entran al indicador.

alter table public.trainings
  add column if not exists closed_at date;

alter table public.consulting_projects
  add column if not exists start_date date,
  add column if not exists estimated_close date,
  add column if not exists closed_at date;

alter table public.recruitment_vacancies
  add column if not exists estimated_close date,
  add column if not exists closed_at date;

-- Un renglón por proyecto que ya tuvo alerta o comentario:
--  - alert_due / alert_sent_at: el correo de "no se cumplió la fecha" sale
--    una sola vez por fecha compromiso (si la fecha se mueve y se vuelve a
--    incumplir, sale otra vez).
--  - context: comentario del responsable en Productividad.
-- project_key = "cap-<id>", "cons-<id>", "recl-<id>" o "psic-<id>".
create table if not exists public.project_tracking (
  project_key text primary key,
  module text not null default '',
  alert_due date,
  alert_sent_at timestamptz,
  alert_sent_to text not null default '',
  context text not null default '',
  context_by text not null default '',
  context_at timestamptz,
  updated_at timestamptz not null default now()
);

-- El equipo lo lee; se escribe solo desde el servidor (llave de servicio).
alter table public.project_tracking enable row level security;

drop policy if exists "team read project_tracking" on public.project_tracking;
create policy "team read project_tracking" on public.project_tracking
  for select to authenticated using (public.is_team());
