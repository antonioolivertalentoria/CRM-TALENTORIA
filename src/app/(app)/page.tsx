import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { TRAINING_STATUSES, PRIORITIES } from "@/lib/constants";
import { StatusSelect } from "@/components/StatusSelect";
import { updateTrainingField } from "@/lib/actions";
import { formatDate, formatTime, todayISO } from "@/lib/format";
import { ZoneNote } from "@/components/ZoneTime";
import type { ActivityEvent, TrainingWithSessions, Session } from "@/lib/types";
import { effectiveDeadline, mexicoToday } from "@/lib/productivity";
import { DIVISION_CONSULTING, DIVISION_PSYCHOMETRICS, DIVISION_RECRUITMENT } from "@/lib/projects";
import { loadProjects, overdueProjects } from "@/lib/projects-data";
import { canSeeConsulting } from "@/lib/consulting-access";
import { canSeeRecruitment } from "@/lib/recruitment-access";
import { canSeePsychometrics } from "@/lib/psychometrics-access";

export const dynamic = "force-dynamic";

const GROUP_ORDER = ["En curso", "Confirmada", "Propuesta", "En seguimiento", "Finalizada", "Cancelada"];

const GROUP_ACCENT: Record<string, string> = {
  "En curso": "border-l-brand-cyan",
  Confirmada: "border-l-cyan-500",
  Propuesta: "border-l-slate-400",
  "En seguimiento": "border-l-teal-500",
  Finalizada: "border-l-emerald-500",
  Cancelada: "border-l-red-400",
};

/** "2026-08-18T19:32:00Z" → "18 ago, 13:32" en horario de México. */
function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-MX", {
      timeZone: "America/Mexico_City",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

const ACTION_ICON: Record<string, string> = {
  creó: "✨",
  completó: "✅",
  editó: "✏️",
  eliminó: "🗑️",
  cambió: "🔁",
  reabrió: "↩️",
  subió: "📎",
};

function nextSession(sessions: Session[]): Session | null {
  const today = todayISO();
  const upcoming = sessions
    .filter((s) => s.session_date && s.session_date >= today && s.status !== "Cancelada" && s.status !== "Impartida")
    .sort((a, b) => (a.session_date! < b.session_date! ? -1 : 1));
  return upcoming[0] ?? null;
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const [{ data }, { data: activityData }, projects, { data: auth }] = await Promise.all([
    supabase
      .from("trainings")
      .select("*, clients(id, company), sessions(*)")
      .order("created_at", { ascending: false }),
    // Registro de actividad (migración 010); si la tabla no existe aún,
    // data llega null y el panel simplemente no se muestra.
    supabase
      .from("activity_log")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(12),
    loadProjects(supabase),
    supabase.auth.getUser(),
  ]);

  // Proyectos vencidos (pasó su fecha estimada de cierre y siguen abiertos),
  // de todas las divisiones que esta persona puede ver. La alerta se queda
  // aquí hasta que el proyecto se cierra.
  const email = auth?.user?.email ?? "";
  const overdue = overdueProjects(projects, mexicoToday()).filter(
    (p) =>
      (p.division !== DIVISION_CONSULTING || canSeeConsulting(email)) &&
      (p.division !== DIVISION_RECRUITMENT || canSeeRecruitment(email)) &&
      (p.division !== DIVISION_PSYCHOMETRICS || canSeePsychometrics(email))
  );
  const activity = (activityData ?? []) as unknown as ActivityEvent[];

  const trainings = (data ?? []) as unknown as TrainingWithSessions[];

  // El tablero muestra solo capacitaciones; los team buildings tienen su
  // propio apartado, pero sus sesiones sí entran a "Próximas sesiones".
  const groups = GROUP_ORDER.map((status) => ({
    status,
    items: trainings.filter((t) => t.status === status && t.kind !== "Team building"),
  })).filter((g) => g.items.length > 0);

  // Sesiones de los próximos 14 días
  const today = todayISO();
  const upcoming = trainings
    .flatMap((t) =>
      t.sessions.map((s) => ({ ...s, training: t }))
    )
    .filter(
      (s) =>
        s.session_date &&
        s.session_date >= today &&
        s.status !== "Cancelada" &&
        s.status !== "Impartida"
    )
    .sort((a, b) => (a.session_date! < b.session_date! ? -1 : 1))
    .slice(0, 6);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-brand-navy">Tablero de capacitaciones</h1>
          <p className="text-sm text-slate-500">
            Todos los proyectos, agrupados por estado — haz clic en una capacitación para ver sesiones y materiales.
          </p>
        </div>
        <Link
          href="/clientes"
          className="rounded-lg bg-gradient-to-r from-brand-cyan to-brand-magenta px-4 py-2 text-sm font-semibold text-white shadow-md transition hover:opacity-90"
        >
          + Nueva capacitación
        </Link>
      </header>

      {/* Proyectos vencidos */}
      {overdue.length > 0 && (
        <section className="rounded-xl border border-red-300 bg-red-50 p-4 shadow-sm" role="alert">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-red-700">
              ⚠ {overdue.length === 1 ? "1 proyecto vencido" : `${overdue.length} proyectos vencidos`}
            </h2>
            <Link href="/productividad" className="text-xs font-semibold text-red-700 underline">
              Ver en Productividad
            </Link>
          </div>
          <p className="mb-3 text-sm text-slate-600">
            Ya pasó su fecha estimada de cierre y siguen abiertos. La alerta se quita cuando el proyecto se cierra.
          </p>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {overdue.map((p) => (
              <li key={p.key}>
                <Link
                  href={p.href}
                  className="block h-full rounded-lg border border-red-200 bg-white p-3 transition hover:border-red-400 hover:shadow"
                >
                  <p className="text-xs font-semibold text-red-700">
                    Debía cerrarse el {formatDate(effectiveDeadline(p.due as string))} · {p.daysLate}{" "}
                    {p.daysLate === 1 ? "día hábil" : "días hábiles"} de atraso
                  </p>
                  <p className="mt-1 font-semibold text-brand-navy">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {[p.division, p.client, p.owner ? `Lo lleva ${p.owner}` : ""].filter(Boolean).join(" · ")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Próximas sesiones */}
      {upcoming.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
            Próximas sesiones
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((s) => (
              <Link
                key={s.id}
                href={`/capacitaciones/${s.training.id}`}
                className="rounded-lg border border-slate-200 p-3 transition hover:border-brand-cyan hover:shadow"
              >
                <p className="text-xs font-semibold text-brand-magenta">
                  {formatDate(s.session_date)}
                  {s.start_time ? ` · ${formatTime(s.start_time)}` : ""}
                </p>
                <ZoneNote date={s.session_date} start={s.start_time} tz={s.timezone} className="mb-0.5" />
                <p className="truncate text-sm font-semibold text-brand-navy">
                  {s.training.short_name}
                  <span className="font-normal text-slate-400"> · Sesión {s.session_number}</span>
                  {s.training.kind === "Team building" && (
                    <span className="ml-1.5 rounded-full bg-brand-magenta/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand-magenta">
                      TB
                    </span>
                  )}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {s.training.clients?.company}
                  {s.facilitator ? ` · Facilita: ${s.facilitator}` : ""}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Actividad reciente: quién hizo los últimos cambios */}
      {activity.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
            Actividad reciente
          </h2>
          <ul className="space-y-1.5">
            {activity.map((a) => (
              <li key={a.id} className="flex items-baseline gap-2 text-sm">
                <span className="shrink-0 text-xs">{ACTION_ICON[a.action] ?? "•"}</span>
                <span className="min-w-0 flex-1 text-slate-600">
                  <span className="font-semibold text-brand-navy">{a.actor || "Alguien"}</span>{" "}
                  {a.summary || `${a.action} ${a.entity_type}`}
                </span>
                <span className="shrink-0 text-xs text-slate-400">{formatTimestamp(a.created_at)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-300">
            Se guardan los movimientos importantes (crear, completar, editar y eliminar); los de más de 90 días se limpian solos.
          </p>
        </section>
      )}

      {/* Tablero por estado */}
      {groups.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-lg font-semibold text-slate-600">Aún no hay capacitaciones</p>
          <p className="mt-1 text-sm text-slate-400">
            Empieza dando de alta un cliente y crea su primera capacitación.
          </p>
          <Link
            href="/clientes"
            className="mt-4 inline-block rounded-lg bg-gradient-to-r from-brand-cyan to-brand-magenta px-4 py-2 text-sm font-semibold text-white shadow-md"
          >
            Ir a clientes
          </Link>
        </div>
      ) : (
        groups.map((group) => (
          <section key={group.status}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-600">
              {group.status}
              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-500">
                {group.items.length}
              </span>
            </h2>
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-400">
                    <th className="px-4 py-2.5 font-semibold">Capacitación</th>
                    <th className="px-3 py-2.5 font-semibold">Cliente</th>
                    <th className="px-3 py-2.5 font-semibold">Estado</th>
                    <th className="px-3 py-2.5 font-semibold">Prioridad</th>
                    <th className="px-3 py-2.5 font-semibold">Responsable</th>
                    <th className="px-3 py-2.5 font-semibold">Sesiones</th>
                    <th className="px-3 py-2.5 font-semibold">Próxima sesión</th>
                  </tr>
                </thead>
                <tbody>
                  {group.items.map((t) => {
                    const total = t.total_sessions ?? t.sessions.length;
                    const done = t.sessions.filter((s) => s.status === "Impartida").length;
                    const next = nextSession(t.sessions);
                    return (
                      <tr
                        key={t.id}
                        className={`border-b border-slate-100 border-l-4 last:border-b-0 hover:bg-slate-50 ${GROUP_ACCENT[group.status] ?? "border-l-slate-300"}`}
                      >
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/capacitaciones/${t.id}`}
                            className="font-semibold text-brand-navy hover:text-brand-cyan-dark hover:underline"
                          >
                            {t.short_name}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <Link
                            href={`/clientes/${t.clients?.id}`}
                            className="text-slate-600 hover:text-brand-cyan-dark hover:underline"
                          >
                            {t.clients?.company ?? "—"}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusSelect
                            value={t.status}
                            options={TRAINING_STATUSES}
                            onChange={updateTrainingField.bind(null, t.id, "status")}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusSelect
                            value={t.priority}
                            options={PRIORITIES}
                            onChange={updateTrainingField.bind(null, t.id, "priority")}
                            small
                          />
                        </td>
                        <td className="px-3 py-2.5 text-slate-600">{t.internal_owner || "—"}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-brand-cyan to-brand-magenta"
                                style={{ width: total ? `${(done / total) * 100}%` : "0%" }}
                              />
                            </div>
                            <span className="text-xs font-medium text-slate-500">
                              {done}/{total || "?"}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">
                          {next ? (
                            <>
                              <span className="font-semibold text-brand-magenta">{formatDate(next.session_date)}</span>
                              {next.start_time ? ` · ${formatTime(next.start_time)}` : ""}
                              <ZoneNote date={next.session_date} start={next.start_time} tz={next.timezone} className="ml-1" />
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </div>
  );
}
