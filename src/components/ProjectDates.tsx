import { formatDate } from "@/lib/format";
import { effectiveDeadline, mexicoToday } from "@/lib/productivity";
import { projectAlert, type ProjectInfo } from "@/lib/projects";

/**
 * Fechas del proyecto en su ficha (04-dic-2026): inicio, cierre estimado y
 * cierre real, con la alerta cuando ya pasó la fecha y sigue abierto. Es
 * la misma lectura que usa Productividad, así que siempre coinciden.
 */

const TONE: Record<string, { box: string; title: string }> = {
  vencido: { box: "border-red-300 bg-red-50", title: "text-red-700" },
  retraso: { box: "border-amber-300 bg-amber-50", title: "text-amber-800" },
  sin_fecha: { box: "border-amber-300 bg-amber-50", title: "text-amber-800" },
  por_vencer: { box: "border-slate-200 bg-white", title: "text-brand-navy" },
  a_tiempo: { box: "border-emerald-300 bg-emerald-50", title: "text-emerald-800" },
};

export function ProjectDates({
  project,
  dueLabel = "Cierre estimado",
  hint,
}: {
  project: ProjectInfo;
  /** Cómo se llama la fecha compromiso en este módulo. */
  dueLabel?: string;
  /** De dónde sale la fecha compromiso (se calcula sola, la captura alguien…). */
  hint?: string;
}) {
  const today = mexicoToday();
  const alert = projectAlert(project, today, formatDate);
  const tone = TONE[alert?.level ?? "por_vencer"];
  const due = project.due ? effectiveDeadline(project.due) : null;

  return (
    <section
      className={`rounded-xl border p-4 shadow-sm ${tone.box}`}
      role={alert?.level === "vencido" ? "alert" : undefined}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-56 flex-1">
          <p className={`text-sm font-bold ${tone.title}`}>
            {alert?.level === "vencido" ? "⚠ " : ""}
            {alert?.title ?? "Fechas del proyecto"}
          </p>
          {alert?.detail && <p className="mt-0.5 text-sm text-slate-600">{alert.detail}</p>}
          {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="text-xs font-semibold text-slate-400">Inicio</dt>
            <dd className="font-semibold text-slate-700">{formatDate(project.start)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-400">{dueLabel}</dt>
            <dd className="font-semibold text-slate-700">{formatDate(due)}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-400">Cierre real</dt>
            <dd className="font-semibold text-slate-700">
              {project.closedAt ? formatDate(project.closedAt) : project.state === "cerrado" ? "Cerrado" : "Abierto"}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
