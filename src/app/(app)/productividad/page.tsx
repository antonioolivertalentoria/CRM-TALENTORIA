import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { syncTaskLedger } from "@/lib/task-ledger";
import { ProductivityDashboard } from "@/components/ProductivityDashboard";
import { formatDate } from "@/lib/format";
import { PROJECTS_START, PSYCHOMETRIC_DELIVERY_DAYS, TRAINING_CLOSE_DAYS } from "@/lib/projects";
import { addMonths, mexicoToday, monthOf, periodLabel } from "@/lib/productivity";
import { loadProductivity, resolvePeriod } from "@/lib/productivity-data";

export const dynamic = "force-dynamic";

export default async function ProductivityPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { mes } = await searchParams;
  const today = mexicoToday();
  const current = monthOf(today);
  const period = resolvePeriod(mes, current);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Antes de leer, la bitácora se pone al día (con la llave de servicio)
  const sync = await syncTaskLedger();

  const {
    months,
    seesAll,
    me,
    people,
    rows,
    active,
    projectTasks,
    taskRows,
    undated,
    projectsReady,
    agreements,
    agreementsReady,
    excluded,
    startedOn,
    directionNames,
    readError,
  } = await loadProductivity(supabase, user, period, today);

  // Pestañas de meses: desde que arrancó la medición (máximo 6 hacia atrás)
  const firstMonth = startedOn ? monthOf(startedOn) : current;
  const tabs: string[] = [];
  for (let p = current; p >= firstMonth && tabs.length < 6; p = addMonths(p, -1)) tabs.unshift(p);
  if (!tabs.includes(period)) tabs.unshift(period);

  const syncProblem = readError ?? (sync.ok ? "" : sync.reason);
  const migrationMissing = syncProblem.includes("task_ledger");

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Productividad</h1>
          <p className="max-w-3xl text-sm text-slate-500">
            Arriba, los proyectos activos de hoy: cuáles van atrasados y, con un clic, qué tareas los atrasan. Abajo, el
            cierre del mes: qué se terminó a tiempo y qué no. Un proyecto es, por ejemplo, una capacitación, un team
            building, una consultoría, un reclutamiento o una psicometría. La metodología está al final de la página.
          </p>
        </div>
        <nav className="flex flex-wrap gap-2" aria-label="Mes">
          {tabs.map((t) => (
            <Link
              key={t}
              href={`/productividad?mes=${t}`}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                t === period
                  ? "bg-gradient-to-r from-brand-cyan to-brand-magenta text-white shadow"
                  : "border border-slate-300 bg-white text-slate-600 hover:border-brand-cyan"
              }`}
            >
              <span className="capitalize">{periodLabel(t)}</span>
              {t === current ? " · en curso" : ""}
            </Link>
          ))}
        </nav>
      </header>

      {migrationMissing ? (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          Falta correr la <strong>migración 024</strong> (bitácora de productividad) en la base.
        </div>
      ) : (
        syncProblem && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
            La información no se pudo actualizar ({syncProblem}). Se vuelve a intentar con cada cambio en el CRM.
          </div>
        )
      )}

      {!projectsReady && !migrationMissing && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800">
          Falta correr la <strong>migración 030</strong> (fechas de proyecto y alertas) en la base: mientras tanto no se
          guardan las fechas de cierre ni los comentarios por proyecto.
        </div>
      )}

      <ProductivityDashboard
        rows={rows}
        active={active}
        projectTasks={projectTasks}
        taskRows={taskRows}
        undated={undated}
        months={months}
        period={period}
        seesAll={seesAll}
        me={me}
        people={people}
        agreements={agreements}
        agreementsReady={agreementsReady}
        excluded={excluded}
      />

      <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer text-base font-bold text-brand-navy">Metodología del indicador</summary>
        <dl className="mt-3 grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
          <div>
            <dt className="font-semibold text-slate-700">Indicador</dt>
            <dd className="text-slate-600">
              Se mide por proyectos, ya no por tareas. Cumplimiento a tiempo = proyectos cerrados en o antes de su fecha
              estimada de cierre ÷ (cerrados a tiempo + cerrados con retraso + vencidos sin cerrar).
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Con retraso y vencido</dt>
            <dd className="text-slate-600">
              <strong>Con retraso</strong>: el proyecto ya se cerró, pero después de su fecha. <strong>Vencido</strong>: ya
              pasó su fecha y sigue abierto. <strong>En plazo</strong>: sigue abierto y aún no llega su fecha.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Activos y en seguimiento</dt>
            <dd className="text-slate-600">
              <strong>Activos</strong> son los proyectos abiertos hoy, sean del mes que sean: <strong>atrasados</strong>{" "}
              (pasó su fecha y siguen abiertos) y en plazo. En cuanto un proyecto se termina pasa a seguimiento: sale de
              los activos y de sus gráficas por persona y por división, y solo cuenta en el cierre de su mes. Las tareas
              de cada proyecto salen de la bitácora de tareas del CRM.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Reporte de cierre de mes</dt>
            <dd className="text-slate-600">
              El botón «Cierre» descarga en PDF qué proyectos del mes se terminaron a tiempo, cuáles con retraso y cuáles
              siguen sin terminar, con las tareas que se atrasaron. El primer día hábil de cada mes llega solo, por correo,
              el del mes anterior.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Cuándo se cierra cada proyecto</dt>
            <dd className="text-slate-600">
              Capacitación: al enviar los entregables (manual, constancias, insignias, DC-3, encuesta e informe); de ahí
              pasa a seguimiento. Mientras le quede una sesión por impartir, no se cierra. Consultoría: al enviar los entregables finales. Reclutamiento: con «Ingreso confirmado»;
              de ahí entra en seguimiento. Psicometría: al entregar el último reporte. El seguimiento ya no cuenta para el
              indicador.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Fecha estimada de cierre</dt>
            <dd className="text-slate-600">
              Capacitación y team building: {TRAINING_CLOSE_DAYS} días hábiles después de la última sesión. Psicometría:{" "}
              {PSYCHOMETRIC_DELIVERY_DAYS} días hábiles después de la fecha de inicio. Consultoría: se captura al dar de
              alta el proyecto. Reclutamiento: la captura el reclutador. Los vencimientos en fin de semana se recorren al
              siguiente día hábil.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Periodo y exclusiones</dt>
            <dd className="text-slate-600">
              Cada proyecto pertenece al mes de su fecha estimada de cierre. No entran los cancelados, los pausados, las
              propuestas ni los que debían cerrarse antes del {formatDate(PROJECTS_START)}, cuando empezó la medición por
              proyectos. Si uno de esos proyectos sigue abierto, aparece entre los atrasados para que no se pierda, aunque no
              cuenta en el porcentaje.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Alertas</dt>
            <dd className="text-slate-600">
              Cuando un proyecto pasa su fecha y sigue abierto, la alerta aparece en su ficha y en el tablero, y sale un
              correo (una sola vez) a Paola y a quien lleva el proyecto.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Tareas por semana</dt>
            <dd className="text-slate-600">
              Es la única gráfica que sigue por tareas: muestra la carga de tareas del mes según su fecha compromiso.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Acuerdos y comentarios</dt>
            <dd className="text-slate-600">
              Los acuerdos de cada mes se registran por persona y cada colaborador confirma su recepción. Quien lleva un
              proyecto con retraso o vencido puede documentar el contexto en su comentario.
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-700">Consulta</dt>
            <dd className="text-slate-600">
              Cada colaborador consulta su información
              {directionNames.length ? `; ${joinNames(directionNames)} consultan la del equipo` : "; dirección consulta la del equipo"}.
            </dd>
          </div>
        </dl>
      </details>
    </div>
  );
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}
