"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { EditableField } from "@/components/EditableField";
import {
  acknowledgeAgreementAction,
  updatePersonAgreementAction,
  updateProjectContextAction,
} from "@/lib/actions";
import { formatDate } from "@/lib/format";
import {
  OUTCOMES,
  OUTCOME_COLOR as COLOR,
  OUTCOME_LABEL as TASK_LABEL,
  PROJECT_LABEL as LABEL,
  PROJECT_OUTCOMES,
  countRows,
  mexicoDate,
  pctOf,
  periodLabel,
  shortPeriodLabel,
  totalOf as total,
  weeksOfMonth,
  type Counts,
  type DashOutcome,
  type DashRow,
  type PersonAgreement,
  type ProjectTask,
} from "@/lib/productivity";

/**
 * Dashboard de productividad. Desde el 04-dic-2026 se mide por PROYECTOS
 * (una capacitación, un reclutamiento, una consultoría…), no por tareas.
 *
 * Desde el 14-dic-2026 (pedido de Oli para Ari) la página separa dos cosas:
 *  - Proyectos activos HOY (atrasados y en plazo), sin importar su mes: el
 *    panorama general. Clic en un proyecto = qué tareas lo están atrasando.
 *  - Cierre del mes: los que ya se terminaron (a tiempo o con retraso)
 *    salen de "activos" y pasan a seguimiento; aquí se ve qué se terminó a
 *    tiempo y qué no. Es lo mismo que trae el reporte de cierre en PDF.
 * Las estadísticas por persona y por división son de los activos, para que
 * lo terminado no las ensucie. Lo único que sigue por tareas es la gráfica
 * "Tareas por semana". La paleta de estados vive en lib/productivity.ts (la
 * comparte el reporte en PDF).
 */

const LINE = "#16345F"; // navy de la marca: serie única de la tendencia
const GRID = "#e1e0d9";
const AXIS = "#c3c2b7";
const MUTED = "#898781";
const TARGET = "#52514e";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// ---------------------------------------------------------------------------

/** En el panel de activos "vencido" se dice "atrasado" (pedido de Oli). */
const ACTIVE_LABEL: Record<DashOutcome, string> = { ...LABEL, vencida: "Atrasados", por_vencer: "En plazo" };
const ACTIVE_OUTCOMES: DashOutcome[] = ["vencida", "por_vencer"];

export function ProductivityDashboard({
  rows,
  active,
  projectTasks,
  taskRows,
  undated,
  months,
  period,
  seesAll,
  me,
  people,
  agreements,
  agreementsReady,
  excluded,
}: {
  /** Proyectos ya clasificados: de aquí sale todo el indicador. */
  rows: DashRow[];
  /** Proyectos abiertos hoy (atrasados y en plazo), de cualquier mes. */
  active: DashRow[];
  /** Tareas de cada proyecto, por llave de proyecto. */
  projectTasks: Record<string, ProjectTask[]>;
  /** Tareas de la bitácora: solo para la gráfica "Tareas por semana". */
  taskRows: DashRow[];
  /** Proyectos abiertos sin fecha estimada de cierre. */
  undated: { key: string; title: string; client: string; module: string; person: string; href: string }[];
  months: string[];
  period: string;
  seesAll: boolean;
  me: string;
  people: string[];
  agreements: (PersonAgreement & { period: string })[];
  agreementsReady: boolean;
  /** Proyectos del periodo que no entran al indicador (para la nota al pie). */
  excluded: { person: string; module: string }[];
}) {
  const [person, setPerson] = useState(seesAll ? "" : me);
  const [module, setModule] = useState("");
  const [outcome, setOutcome] = useState<DashOutcome | "">("");

  const modules = useMemo(
    () => [...new Set([...rows, ...active, ...undated].map((r) => r.module || "Otros"))].sort((a, b) => a.localeCompare(b, "es")),
    [rows, active, undated]
  );

  const scoped = useMemo(
    () => rows.filter((r) => (!person || r.person === person) && (!module || (r.module || "Otros") === module)),
    [rows, person, module]
  );
  const monthRows = useMemo(() => scoped.filter((r) => r.period === period), [scoped, period]);
  const taskMonthRows = useMemo(
    () =>
      taskRows.filter(
        (r) => r.period === period && (!person || r.person === person) && (!module || (r.module || "Otros") === module)
      ),
    [taskRows, period, person, module]
  );
  const undatedScoped = undated
    .filter((u) => (!person || u.person === person) && (!module || u.module === module))
    .sort((a, b) => a.client.localeCompare(b.client, "es") || a.title.localeCompare(b.title, "es"));
  const activeScoped = useMemo(
    () => active.filter((r) => (!person || r.person === person) && (!module || (r.module || "Otros") === module)),
    [active, person, module]
  );
  const activeLate = activeScoped.filter((r) => r.outcome === "vencida");
  const activeOk = activeScoped.filter((r) => r.outcome === "por_vencer");
  const counts = useMemo(() => countRows(monthRows), [monthRows]);
  const pct = pctOf(counts);
  const prevPeriod = months.length > 1 ? months[months.length - 2] : null;
  const prevPct = prevPeriod ? pctOf(countRows(scoped.filter((r) => r.period === prevPeriod))) : null;
  const lateRows = monthRows.filter((r) => r.outcome === "tarde");
  const avgLate = lateRows.length
    ? Math.round((lateRows.reduce((s, r) => s + r.daysLate, 0) / lateRows.length) * 10) / 10
    : null;

  const agreementOf = (p: string, per: string) => agreements.find((a) => a.person === p && a.period === per) ?? null;
  const target = person ? agreementOf(person, period)?.target_pct ?? null : null;

  const trend = months.map((p) => {
    const c = countRows(scoped.filter((r) => r.period === p));
    return {
      period: p,
      pct: pctOf(c),
      aTiempo: c.a_tiempo,
      base: c.a_tiempo + c.tarde + c.vencida,
      target: person ? agreementOf(person, p)?.target_pct ?? null : null,
    };
  });

  // Cierre del mes por persona (tabla) y activos por persona y división (gráficas)
  const byPerson = people.map((p) => ({
    label: p,
    counts: countRows(rows.filter((r) => r.period === period && r.person === p && (!module || (r.module || "Otros") === module))),
  }));
  const activeByPerson = people.map((p) => ({
    label: p,
    counts: countRows(active.filter((r) => r.person === p && (!module || (r.module || "Otros") === module))),
  }));
  const activeByModule = modules.map((m) => ({
    label: m,
    counts: countRows(activeScoped.filter((r) => (r.module || "Otros") === m)),
  }));
  const excludedCount = excluded.filter((e) => (!person || e.person === person) && (!module || e.module === module)).length;
  const filtered = person || module || outcome;
  const teamView = seesAll && !person;

  return (
    <div className="space-y-5">
      {/* Filtros: una sola fila, arriba de todo lo que afectan */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        {seesAll && (
          <label className="text-xs font-semibold text-slate-500">
            Persona
            <select
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              className="mt-1 block min-w-48 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-700 focus:border-brand-cyan focus:outline-none"
            >
              <option value="">Todo el equipo</option>
              {people.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="text-xs font-semibold text-slate-500">
          División
          <select
            value={module}
            onChange={(e) => setModule(e.target.value)}
            className="mt-1 block min-w-44 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-700 focus:border-brand-cyan focus:outline-none"
          >
            <option value="">Todas</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-500">
          Estado
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as DashOutcome | "")}
            className="mt-1 block min-w-44 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-700 focus:border-brand-cyan focus:outline-none"
          >
            <option value="">Todos</option>
            {PROJECT_OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {LABEL[o]}
              </option>
            ))}
          </select>
        </label>
        {filtered && (
          <button
            type="button"
            onClick={() => {
              if (seesAll) setPerson("");
              setModule("");
              setOutcome("");
            }}
            className="rounded-md px-2 py-1.5 text-sm font-medium text-brand-navy hover:bg-slate-100"
          >
            Quitar filtros
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-3 self-center">
          <p className="text-xs text-slate-400">
            {person || "Todo el equipo"} · {module || "todas las divisiones"} · <span className="capitalize">{periodLabel(period)}</span>
          </p>
          <ReportButton period={period} person={person} module={module} kind="cierre" />
          <ReportButton period={period} person={person} module={module} />
        </div>
      </div>

      {/* Indicadores: el cumplimiento y los terminados son del mes; activos y atrasados, de hoy */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <HeroTile pct={pct} prevPct={prevPct} prevLabel={prevPeriod ? shortPeriodLabel(prevPeriod) : ""} counts={counts} target={target} trend={trend} />
        <StatTile
          label="Activos hoy"
          value={activeScoped.length}
          note={`${activeOk.length} en plazo`}
          active={outcome === "por_vencer"}
          onClick={() => setOutcome(outcome === "por_vencer" ? "" : "por_vencer")}
        />
        <StatTile
          label="Atrasados hoy"
          value={activeLate.length}
          note="Pasó su fecha y siguen abiertos"
          swatch={COLOR.vencida}
          active={outcome === "vencida"}
          onClick={() => setOutcome(outcome === "vencida" ? "" : "vencida")}
        />
        <StatTile
          label="Terminados a tiempo"
          value={counts.a_tiempo}
          note={`En ${periodLabel(period)}`}
          swatch={COLOR.a_tiempo}
          active={outcome === "a_tiempo"}
          onClick={() => setOutcome(outcome === "a_tiempo" ? "" : "a_tiempo")}
        />
        <StatTile
          label="Terminados con retraso"
          value={counts.tarde}
          note={avgLate !== null ? `Retraso promedio: ${avgLate} ${avgLate === 1 ? "día hábil" : "días hábiles"}` : `En ${periodLabel(period)}`}
          swatch={COLOR.tarde}
          active={outcome === "tarde"}
          onClick={() => setOutcome(outcome === "tarde" ? "" : "tarde")}
        />
      </div>

      {/* Panorama de hoy: solo lo que sigue abierto */}
      {(outcome === "" || outcome === "vencida" || outcome === "por_vencer") && (
        <Card
          title={`Proyectos activos hoy · ${activeScoped.length}`}
          subtitle="Lo que sigue abierto, sea del mes que sea. Clic en un proyecto para ver qué tareas lo están atrasando. Los terminados pasan a seguimiento y salen de esta lista."
        >
          {outcome !== "por_vencer" && (
            <ProjectGroup
              title={`Atrasados · ${activeLate.length}`}
              outcome="vencida"
              rows={activeLate}
              tasks={projectTasks}
              showPerson={teamView}
              empty="Ningún proyecto activo va atrasado."
              open
            />
          )}
          {outcome !== "vencida" && (
            <ProjectGroup
              title={`En plazo · ${activeOk.length}`}
              outcome="por_vencer"
              rows={activeOk}
              tasks={projectTasks}
              showPerson={teamView}
              empty="No hay proyectos abiertos en plazo."
              open={activeLate.length === 0 || outcome === "por_vencer"}
            />
          )}
        </Card>
      )}

      {/* Abiertos que no se pueden medir: todos, con su cliente */}
      {undatedScoped.length > 0 && (outcome === "" || outcome === "por_vencer") && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            {plural(undatedScoped.length, "proyecto abierto no tiene", "proyectos abiertos no tienen")} fecha estimada de
            cierre, así que todavía no se {undatedScoped.length === 1 ? "puede" : "pueden"} medir:
          </p>
          <ul className="mt-2 grid gap-x-6 gap-y-1 md:grid-cols-2">
            {undatedScoped.map((u) => (
              <li key={u.key}>
                <Link href={u.href} className="underline hover:text-brand-navy">
                  {u.client ? `${u.client} · ${u.title}` : u.title}
                </Link>{" "}
                <span className="text-xs text-amber-700">
                  ({u.module}
                  {teamView ? ` · ${u.person}` : ""})
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Cierre del mes: qué se terminó a tiempo y qué no */}
      {outcome !== "por_vencer" && (
        <MonthClose
          period={period}
          isCurrent={period === mexicoDate(new Date().toISOString()).slice(0, 7)}
          rows={monthRows}
          tasks={projectTasks}
          outcome={outcome}
          showPerson={teamView}
        />
      )}

      {/* Tendencia y carga semanal */}
      <div className="grid gap-4 lg:grid-cols-5">
        <Card
          className="lg:col-span-3"
          title="Cumplimiento a tiempo por mes"
          subtitle="Porcentaje de proyectos cerrados en su fecha estimada de cierre, últimos seis meses."
        >
          <TrendChart points={trend} />
        </Card>
        <Card className="lg:col-span-2" title="Tareas por semana" subtitle="Según su fecha compromiso dentro del mes.">
          <Legend items={OUTCOMES} labels={TASK_LABEL} />
          <WeekChart period={period} rows={taskMonthRows} />
        </Card>
      </div>

      {/* Desglose */}
      <div className="grid gap-4 lg:grid-cols-2">
        {teamView ? (
          <Card title="Activos por persona" subtitle="Proyectos abiertos hoy. Clic en una persona para ver su detalle.">
            <Legend items={ACTIVE_OUTCOMES} labels={ACTIVE_LABEL} />
            <StackedRows
              rows={activeByPerson}
              outcomes={ACTIVE_OUTCOMES}
              labels={ACTIVE_LABEL}
              onPick={(p) => setPerson(p)}
              empty="Nadie tiene proyectos abiertos."
            />
          </Card>
        ) : (
          <AgreementCard
            period={period}
            person={person}
            agreement={agreementOf(person, period)}
            editable={seesAll}
            isMe={person === me}
            ready={agreementsReady}
          />
        )}
        <Card title="Activos por división" subtitle="Proyectos abiertos hoy. Clic en una división para filtrar.">
          <Legend items={ACTIVE_OUTCOMES} labels={ACTIVE_LABEL} />
          <StackedRows
            rows={activeByModule}
            outcomes={ACTIVE_OUTCOMES}
            labels={ACTIVE_LABEL}
            onPick={(m) => setModule(m === module ? "" : m)}
            empty="No hay proyectos abiertos."
          />
        </Card>
      </div>

      <div className="grid gap-4">
        {teamView ? (
          <AgreementsOverview
            period={period}
            people={people}
            agreementOf={(p) => agreementOf(p, period)}
            ready={agreementsReady}
            onPick={(p) => setPerson(p)}
          />
        ) : (
          <Card title="Resumen" subtitle={`${person} · ${periodLabel(period)}`}>
            <SummaryTable rows={[{ label: person, counts }]} />
          </Card>
        )}
      </div>

      {teamView && (
        <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
            Ver el cierre de <span>{periodLabel(period)}</span> por persona
          </summary>
          <div className="mt-3">
            <SummaryTable rows={byPerson} />
          </div>
        </details>
      )}

      {excludedCount > 0 && (
        <p className="text-xs text-slate-400">
          {plural(excludedCount, "proyecto del periodo no se considera", "proyectos del periodo no se consideran")} en el
          indicador (ver metodología).
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Reporte en PDF

/**
 * Descarga el reporte del mes con los filtros de arriba: sin persona
 * elegida sale el del equipo (desglose por persona); con persona, el
 * individual (acuerdos y detalle de todas sus tareas). Respeta también el
 * proceso seleccionado.
 */
function ReportButton({
  period,
  person,
  module,
  kind = "productividad",
}: {
  period: string;
  person: string;
  module: string;
  /** "cierre" = qué proyectos del mes se terminaron a tiempo y cuáles no. */
  kind?: "productividad" | "cierre";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const who = person ? `de ${person.split(" ")[0]}` : "del equipo";
  const label = kind === "cierre" ? `📄 Cierre de ${shortPeriodLabel(period)}` : `📄 Generar reporte ${who}`;

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const qs = new URLSearchParams({ mes: period });
      if (kind === "cierre") qs.set("tipo", "cierre");
      if (person) qs.set("persona", person);
      if (module) qs.set("proceso", module);
      const res = await fetch(`/api/reporte-productividad?${qs.toString()}`, { cache: "no-store" });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "No se pudo generar el reporte.");
      }
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `reporte-productividad-${period}.pdf`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar el reporte.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={generate}
        disabled={busy}
        title={
          kind === "cierre"
            ? `Qué proyectos de ${periodLabel(period)} se terminaron a tiempo y cuáles no${person ? ` (${person})` : ""}${module ? ` en ${module}` : ""}`
            : `PDF del mes ${person ? `de ${person}` : "de todo el equipo"}${module ? ` en ${module}` : ""}`
        }
        className={
          kind === "cierre"
            ? "inline-flex items-center gap-1.5 rounded-full border border-brand-navy px-4 py-1.5 text-sm font-semibold text-brand-navy transition hover:bg-slate-50 disabled:opacity-60"
            : "inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-brand-cyan to-brand-magenta px-4 py-1.5 text-sm font-semibold text-white shadow transition hover:opacity-90 disabled:opacity-60"
        }
      >
        {busy ? "Generando…" : label}
      </button>
      {error && <span className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Piezas

function Card({
  title,
  subtitle,
  className = "",
  children,
}: {
  title: string;
  subtitle?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
      <h2 className="text-base font-bold text-brand-navy">{title}</h2>
      {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Legend({
  items = PROJECT_OUTCOMES,
  labels = LABEL,
}: {
  items?: DashOutcome[];
  labels?: Record<DashOutcome, string>;
}) {
  return (
    <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
      {items.map((o) => (
        <span key={o} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLOR[o] }} />
          {labels[o]}
        </span>
      ))}
    </div>
  );
}

function Tooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
      style={{ left: x, top: y - 8 }}
    >
      {children}
    </div>
  );
}

function TipRow({ color, label, value }: { color?: string; label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-slate-500">
        {color && <span className="inline-block h-0.5 w-3 rounded" style={{ background: color }} />}
        {label}
      </span>
      <span className="font-semibold tabular-nums text-slate-900">{value}</span>
    </div>
  );
}

function Sparkline({ values }: { values: (number | null)[] }) {
  const W = 120;
  const H = 32;
  const n = values.length;
  const pts = values.map((v, i) => (v === null ? null : { x: (i / Math.max(1, n - 1)) * (W - 8) + 4, y: 4 + (H - 8) * (1 - v / 100) }));
  const known = pts.filter((p): p is { x: number; y: number } => p !== null);
  if (known.length === 0) return null;
  const last = pts[n - 1];
  return (
    <svg width={W} height={H} aria-hidden="true">
      <polyline points={known.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={AXIS} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {last && <circle cx={last.x} cy={last.y} r={4} fill={LINE} stroke="#fff" strokeWidth={2} />}
    </svg>
  );
}

function HeroTile({
  pct,
  prevPct,
  prevLabel,
  counts,
  target,
  trend,
}: {
  pct: number | null;
  prevPct: number | null;
  prevLabel: string;
  counts: Counts;
  target: number | null;
  trend: { pct: number | null }[];
}) {
  const base = counts.a_tiempo + counts.tarde + counts.vencida;
  const delta = pct !== null && prevPct !== null ? pct - prevPct : null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:col-span-2">
      <p className="text-sm font-semibold text-slate-500">Cumplimiento a tiempo</p>
      <div className="mt-1 flex items-end justify-between gap-3">
        <div>
          <p className="text-5xl font-bold text-brand-navy">{pct === null ? "—" : `${pct}%`}</p>
          <p className="mt-1 text-sm text-slate-500">
            {base === 0
              ? "Aún no hay proyectos evaluados en el periodo."
              : `${counts.a_tiempo} de ${base} ${base === 1 ? "proyecto evaluado" : "proyectos evaluados"}`}
          </p>
          <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
            {delta !== null && (
              <span className={delta >= 0 ? "font-semibold text-[#006300]" : "font-semibold text-[#9a3412]"}>
                {delta >= 0 ? "▲" : "▼"} {Math.abs(delta)} pts vs {prevLabel}
              </span>
            )}
            {target !== null && <span className="text-slate-500">Meta acordada: {target}%</span>}
          </div>
        </div>
        <Sparkline values={trend.map((t) => t.pct)} />
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  note,
  swatch,
  active,
  onClick,
}: {
  label: string;
  value: number;
  note: string;
  swatch?: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-xl border bg-white p-5 text-left shadow-sm transition hover:border-brand-cyan ${
        active ? "border-brand-cyan ring-2 ring-brand-cyan/20" : "border-slate-200"
      }`}
    >
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500">
        {swatch && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: swatch }} />}
        {label}
      </p>
      <p className="mt-1 text-3xl font-bold text-brand-navy">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{note}</p>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Gráficas

function TrendChart({
  points,
}: {
  points: { period: string; pct: number | null; aTiempo: number; base: number; target: number | null }[];
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 230;
  const padL = 44;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = Math.max(0, w - padL - padR);
  const innerH = H - padT - padB;
  const n = points.length;
  const band = n ? innerW / n : 0;
  const x = (i: number) => padL + band * i + band / 2;
  const y = (v: number) => padT + innerH * (1 - v / 100);

  // Tramos de meses consecutivos con dato (un mes sin tareas corta la línea)
  const segments: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  points.forEach((p, i) => {
    if (p.pct === null) {
      if (cur.length) segments.push(cur);
      cur = [];
    } else cur.push({ i, v: p.pct });
  });
  if (cur.length) segments.push(cur);
  const lastIdx = [...points.keys()].reverse().find((i) => points[i].pct !== null);
  const anyTarget = points.some((p) => p.target !== null);
  const empty = points.every((p) => p.pct === null);

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      {anyTarget && (
        <div className="mb-2 flex gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: LINE }} />
            Cumplimiento
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 rounded" style={{ background: TARGET }} />
            Meta acordada
          </span>
        </div>
      )}
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Cumplimiento a tiempo por mes">
          {[0, 25, 50, 75, 100].map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED} className="tabular-nums">
                {t}%
              </text>
            </g>
          ))}
          {points.map((p, i) => (
            <text key={p.period} x={x(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={MUTED} className="capitalize">
              {shortPeriodLabel(p.period)}
            </text>
          ))}
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke={AXIS} strokeWidth={1} />}
          {segments.map((seg, k) => (
            <g key={k}>
              {seg.length > 1 && (
                <path
                  d={`M${x(seg[0].i)},${y(0)} ${seg.map((s) => `L${x(s.i)},${y(s.v)}`).join(" ")} L${x(seg[seg.length - 1].i)},${y(0)} Z`}
                  fill={LINE}
                  opacity={0.08}
                />
              )}
              <polyline
                points={seg.map((s) => `${x(s.i)},${y(s.v)}`).join(" ")}
                fill="none"
                stroke={LINE}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          ))}
          {points.map((p, i) =>
            p.target !== null ? (
              <line key={`t${i}`} x1={x(i) - 14} x2={x(i) + 14} y1={y(p.target)} y2={y(p.target)} stroke={TARGET} strokeWidth={2} strokeLinecap="round" />
            ) : null
          )}
          {points.map((p, i) =>
            p.pct !== null ? (
              <circle key={`c${i}`} cx={x(i)} cy={y(p.pct)} r={hover === i ? 5 : 4} fill={LINE} stroke="#fff" strokeWidth={2} />
            ) : null
          )}
          {lastIdx !== undefined && points[lastIdx].pct !== null && (
            <text x={x(lastIdx)} y={y(points[lastIdx].pct!) - 12} textAnchor="middle" fontSize={12} fontWeight={600} fill="#0b0b0b">
              {points[lastIdx].pct}%
            </text>
          )}
          {points.map((p, i) => (
            <rect
              key={`h${i}`}
              x={padL + band * i}
              y={padT}
              width={band}
              height={innerH}
              fill="transparent"
              tabIndex={0}
              aria-label={`${periodLabel(p.period)}: ${p.pct === null ? "sin proyectos evaluados" : `${p.pct}%`}`}
              onPointerEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
            />
          ))}
        </svg>
      )}
      {empty && w > 0 && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-slate-400">
          Aún no hay proyectos evaluados en estos meses.
        </p>
      )}
      {hover !== null && w > 0 && (
        <Tooltip x={Math.min(Math.max(x(hover), 80), w - 80)} y={points[hover].pct !== null ? y(points[hover].pct!) : padT + innerH / 2}>
          <p className="mb-1 font-semibold capitalize text-slate-700">{periodLabel(points[hover].period)}</p>
          <TipRow color={LINE} label="Cumplimiento" value={points[hover].pct === null ? "—" : `${points[hover].pct}%`} />
          <TipRow label="A tiempo" value={`${points[hover].aTiempo} de ${points[hover].base}`} />
          {points[hover].target !== null && <TipRow color={TARGET} label="Meta acordada" value={`${points[hover].target}%`} />}
        </Tooltip>
      )}
    </div>
  );
}

/** Rectángulo con las esquinas de arriba redondeadas (punta de la columna). */
function topRoundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${y + h} Z`;
}

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = Math.ceil(v / 4);
  return step * 4;
}

function WeekChart({ period, rows }: { period: string; rows: DashRow[] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const weeks = weeksOfMonth(period);
  const data = weeks.map((wk) => countRows(rows.filter((r) => r.deadline >= wk.start && r.deadline <= wk.end)));
  const max = niceMax(Math.max(0, ...data.map(total)));
  const H = 230;
  const padL = 32;
  const padR = 8;
  const padT = 22;
  const padB = 30;
  const innerW = Math.max(0, w - padL - padR);
  const innerH = H - padT - padB;
  const band = weeks.length ? innerW / weeks.length : 0;
  const barW = Math.min(24, band * 0.6);
  const y = (v: number) => padT + innerH * (1 - v / max);
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];

  return (
    <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Tareas por semana del mes">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? AXIS : GRID} strokeWidth={1} />
              <text x={padL - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={MUTED} className="tabular-nums">
                {t}
              </text>
            </g>
          ))}
          {weeks.map((wk, i) => {
            const cx = padL + band * i + band / 2;
            const c = data[i];
            const tot = total(c);
            let cum = 0;
            const present = OUTCOMES.filter((o) => c[o] > 0);
            return (
              <g key={wk.start} opacity={hover === null || hover === i ? 1 : 0.55}>
                {present.map((o, k) => {
                  const yTop = y(cum + c[o]);
                  let yBot = y(cum);
                  if (k > 0) yBot -= 2; // 2px de separación entre segmentos
                  cum += c[o];
                  const h = yBot - yTop;
                  if (h <= 0) return null;
                  const isTop = k === present.length - 1;
                  return isTop ? (
                    <path key={o} d={topRoundedRect(cx - barW / 2, yTop, barW, h, 4)} fill={COLOR[o]} />
                  ) : (
                    <rect key={o} x={cx - barW / 2} y={yTop} width={barW} height={h} fill={COLOR[o]} />
                  );
                })}
                {tot > 0 && (
                  <text x={cx} y={y(tot) - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="#0b0b0b">
                    {tot}
                  </text>
                )}
                <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill={MUTED}>
                  {wk.label}
                </text>
                <rect
                  x={padL + band * i}
                  y={padT}
                  width={band}
                  height={innerH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={`Semana ${wk.label}: ${tot} tareas`}
                  onPointerEnter={() => setHover(i)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && w > 0 && (
        <Tooltip x={Math.min(Math.max(padL + band * hover + band / 2, 80), w - 80)} y={y(total(data[hover]))}>
          <p className="mb-1 font-semibold text-slate-700">Semana {weeks[hover].label}</p>
          {OUTCOMES.map((o) => (data[hover][o] > 0 ? <TipRow key={o} color={COLOR[o]} label={TASK_LABEL[o]} value={data[hover][o]} /> : null))}
          <TipRow label="Total" value={total(data[hover])} />
        </Tooltip>
      )}
    </div>
  );
}

function StackedRows({
  rows,
  onPick,
  empty,
  outcomes = PROJECT_OUTCOMES,
  labels = LABEL,
}: {
  rows: { label: string; counts: Counts }[];
  onPick?: (label: string) => void;
  empty: string;
  /** Estados que se apilan (en activos: atrasados y en plazo). */
  outcomes?: DashOutcome[];
  labels?: Record<DashOutcome, string>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; label: string; o: DashOutcome; n: number; tot: number } | null>(null);
  const sum = (c: Counts) => outcomes.reduce((acc, o) => acc + c[o], 0);
  const visible = rows.filter((r) => sum(r.counts) > 0);
  const max = Math.max(1, ...visible.map((r) => sum(r.counts)));
  const showPct = outcomes.includes("a_tiempo");
  if (visible.length === 0) return <p className="text-sm italic text-slate-400">{empty}</p>;

  return (
    <div ref={boxRef} className="relative space-y-2" onPointerLeave={() => setTip(null)}>
      {visible.map((r) => {
        const tot = sum(r.counts);
        const pct = showPct ? pctOf(r.counts) : null;
        return (
          <button
            key={r.label}
            type="button"
            onClick={() => onPick?.(r.label)}
            className="grid w-full grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-3 rounded-md px-1 py-1 text-left hover:bg-slate-50"
          >
            <span className="truncate text-sm text-slate-700">{r.label}</span>
            <span className="flex h-5 items-center">
              <span className="flex h-4 gap-[2px]" style={{ width: `${(tot / max) * 100}%` }}>
                {outcomes.filter((o) => r.counts[o] > 0).map((o, i, arr) => (
                  <span
                    key={o}
                    className={`h-full ${i === arr.length - 1 ? "rounded-r" : ""}`}
                    style={{ flexGrow: r.counts[o], flexBasis: 0, background: COLOR[o], minWidth: 3 }}
                    onPointerMove={(e) => {
                      const box = boxRef.current?.getBoundingClientRect();
                      if (!box) return;
                      setTip({ x: e.clientX - box.left, y: e.clientY - box.top, label: r.label, o, n: r.counts[o], tot });
                    }}
                  />
                ))}
              </span>
            </span>
            <span className="text-right text-sm tabular-nums text-slate-500">
              {tot}
              {pct !== null && <span className="ml-1 text-xs text-slate-400">· {pct}%</span>}
              {!showPct && r.counts.vencida > 0 && (
                <span className="ml-1 text-xs text-[#9a3412]">· {r.counts.vencida} atr.</span>
              )}
            </span>
          </button>
        );
      })}
      {tip && (
        <Tooltip x={tip.x} y={tip.y}>
          <p className="mb-1 font-semibold text-slate-700">{tip.label}</p>
          <TipRow color={COLOR[tip.o]} label={labels[tip.o]} value={tip.n} />
          <TipRow label={showPct ? "Total del mes" : "Total activos"} value={tip.tot} />
        </Tooltip>
      )}
    </div>
  );
}

function SummaryTable({ rows }: { rows: { label: string; counts: Counts }[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-400">
            <th className="py-1 pr-2 font-semibold">Persona</th>
            {PROJECT_OUTCOMES.map((o) => (
              <th key={o} className="px-2 py-1 text-right font-semibold">
                {LABEL[o]}
              </th>
            ))}
            <th className="py-1 pl-2 text-right font-semibold">Cumplimiento</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pct = pctOf(r.counts);
            return (
              <tr key={r.label} className="border-t border-slate-100">
                <td className="py-1.5 pr-2 text-slate-700">{r.label}</td>
                {PROJECT_OUTCOMES.map((o) => (
                  <td key={o} className="px-2 py-1.5 text-right tabular-nums text-slate-600">
                    {r.counts[o]}
                  </td>
                ))}
                <td className="py-1.5 pl-2 text-right font-semibold tabular-nums text-brand-navy">{pct === null ? "—" : `${pct}%`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Acuerdos por persona

function AgreementCard({
  period,
  person,
  agreement,
  editable,
  isMe,
  ready,
}: {
  period: string;
  person: string;
  agreement: PersonAgreement | null;
  editable: boolean;
  isMe: boolean;
  ready: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <Card title={`Acuerdos de ${periodLabel(period)}`} subtitle={person}>
      {!ready ? (
        <p className="text-sm text-amber-700">Para registrar acuerdos por persona falta correr la migración 025 en la base.</p>
      ) : (
        <div className="space-y-3">
          <div>
            <p className="text-xs font-semibold text-slate-400">Prioridades y entregables del mes</p>
            {editable ? (
              <EditableField
                value={agreement?.body ?? ""}
                onSave={(v) => updatePersonAgreementAction(period, person, "body", v)}
                multiline
                rows={4}
                placeholder="Prioridades, entregables clave y consideraciones del mes (vacaciones, cargas especiales…)"
              />
            ) : agreement?.body ? (
              <p className="whitespace-pre-wrap text-sm text-slate-700">{agreement.body}</p>
            ) : (
              <p className="text-sm italic text-slate-400">Sin acuerdos registrados para este mes.</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-semibold text-slate-400">Meta de cumplimiento a tiempo</p>
            {editable ? (
              <span className="inline-flex w-24 items-center gap-1">
                <EditableField
                  value={agreement?.target_pct?.toString() ?? ""}
                  onSave={(v) => updatePersonAgreementAction(period, person, "target_pct", v)}
                  type="number"
                  placeholder="—"
                />
                <span className="text-sm text-slate-500">%</span>
              </span>
            ) : (
              <span className="text-sm font-semibold text-brand-navy">
                {agreement?.target_pct != null ? `${agreement.target_pct}%` : "Sin meta definida"}
              </span>
            )}
          </div>
          {agreement && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-400">
              <span>
                {agreement.updated_by ? `Registrado por ${agreement.updated_by}` : "Registrado"}
                {agreement.updated_at ? ` el ${formatDate(mexicoDate(agreement.updated_at))}` : ""}
              </span>
              {agreement.acknowledged_at ? (
                <span className="font-semibold text-[#006300]">✓ Enterado el {formatDate(mexicoDate(agreement.acknowledged_at))}</span>
              ) : isMe ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const res = await acknowledgeAgreementAction(period);
                      setError(res?.error ?? "");
                    })
                  }
                  className="rounded-md bg-gradient-to-r from-brand-cyan to-brand-magenta px-3 py-1 text-xs font-semibold text-white shadow disabled:opacity-50"
                >
                  Enterado
                </button>
              ) : (
                <span>Pendiente de acuse</span>
              )}
            </div>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      )}
    </Card>
  );
}

function AgreementsOverview({
  period,
  people,
  agreementOf,
  ready,
  onPick,
}: {
  period: string;
  people: string[];
  agreementOf: (person: string) => PersonAgreement | null;
  ready: boolean;
  onPick: (person: string) => void;
}) {
  return (
    <Card title={`Acuerdos de ${periodLabel(period)}`} subtitle="Por persona. Clic para ver o registrar.">
      {!ready ? (
        <p className="text-sm text-amber-700">Para registrar acuerdos por persona falta correr la migración 025 en la base.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-400">
              <th className="py-1 font-semibold">Persona</th>
              <th className="py-1 text-right font-semibold">Meta</th>
              <th className="py-1 text-right font-semibold">Acuse</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => {
              const a = agreementOf(p);
              return (
                <tr key={p} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => onPick(p)}>
                  <td className="py-1.5 text-slate-700">{p}</td>
                  <td className="py-1.5 text-right tabular-nums text-slate-600">{a?.target_pct != null ? `${a.target_pct}%` : "—"}</td>
                  <td className="py-1.5 text-right text-xs">
                    {!a ? (
                      <span className="text-slate-400">Sin acuerdos</span>
                    ) : a.acknowledged_at ? (
                      <span className="font-semibold text-[#006300]">✓ Enterado</span>
                    ) : (
                      <span className="text-slate-500">Pendiente</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Proyectos

// ---------------------------------------------------------------------------
// Proyectos: activos de hoy y cierre del mes

function diasHabiles(n: number): string {
  return `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;
}

/** El título de la tarea sin el nombre del proyecto pegado al final. */
function taskTitle(t: ProjectTask, project: string): string {
  const suffix = ` · ${project}`;
  return project && t.title.endsWith(suffix) ? t.title.slice(0, -suffix.length) : t.title;
}

/** Lo que dice el renglón del proyecto a la derecha. */
function projectStatus(r: DashRow): string {
  if (r.outcome === "vencida") return `Atrasado · ${diasHabiles(r.daysLate)}`;
  if (r.outcome === "tarde") return `Terminó ${diasHabiles(r.daysLate)} tarde`;
  if (r.outcome === "a_tiempo") return `Terminado el ${formatDate(r.closedAt)}`;
  return `Cierra el ${formatDate(r.deadline)}`;
}

function ProjectGroup({
  title,
  outcome,
  rows,
  tasks,
  showPerson,
  empty,
  open = false,
  note,
}: {
  title: string;
  outcome: DashOutcome;
  rows: DashRow[];
  tasks: Record<string, ProjectTask[]>;
  showPerson: boolean;
  empty: string;
  /** Abierto de entrada. */
  open?: boolean;
  note?: string;
}) {
  const [limit, setLimit] = useState(15);
  return (
    <details open={open} className="group mt-3 first:mt-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-1 text-sm font-bold text-slate-700">
        <span className="inline-block w-3 text-xs text-slate-400 transition group-open:rotate-90">▶</span>
        <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLOR[outcome] }} />
        {title}
        {note && <span className="text-xs font-normal text-slate-400">· {note}</span>}
      </summary>
      {rows.length === 0 ? (
        <p className="py-1 pl-5 text-sm italic text-slate-400">{empty}</p>
      ) : (
        <div className="divide-y divide-slate-100 pl-5">
          {rows.slice(0, limit).map((r) => (
            <ProjectItem key={r.key} row={r} tasks={tasks[r.key] ?? []} showPerson={showPerson} />
          ))}
        </div>
      )}
      {rows.length > limit && (
        <button type="button" onClick={() => setLimit(limit + 30)} className="mt-1 pl-5 text-sm font-medium text-brand-navy hover:underline">
          Ver más ({rows.length - limit} restantes)
        </button>
      )}
    </details>
  );
}

/** Un proyecto: clic para ver qué tareas lo están atrasando. */
function ProjectItem({ row, tasks, showPerson }: { row: DashRow; tasks: ProjectTask[]; showPerson: boolean }) {
  const [open, setOpen] = useState(false);
  const lateOpen = tasks.filter((t) => t.open && t.late);
  const waiting = tasks.filter((t) => t.open && !t.late && t.waitingFor);
  const pending = tasks.filter((t) => t.open && !t.late && !t.waitingFor);
  const lateClosed = tasks.filter((t) => !t.open && t.late);
  const needsComment = row.outcome === "tarde" || row.outcome === "vencida";
  // Un proyecto terminado ya está en seguimiento: lo que le quede abierto no lo atrasa
  const badge = !row.open
    ? row.outcome === "tarde" && lateClosed.length
      ? `${lateClosed.length} ${lateClosed.length === 1 ? "tarea se atrasó" : "tareas se atrasaron"}`
      : ""
    : lateOpen.length
        ? `${lateOpen.length} ${lateOpen.length === 1 ? "tarea atrasada" : "tareas atrasadas"}`
        : row.open && tasks.length
          ? `${tasks.length} ${tasks.length === 1 ? "tarea pendiente" : "tareas pendientes"}`
          : "";

  return (
    <div className="py-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-md text-left hover:bg-slate-50"
      >
        <span className="min-w-0">
          <span className="mr-1.5 inline-block w-3 text-xs text-slate-400">{open ? "▾" : "▸"}</span>
          <span className="text-sm font-medium text-slate-800">{row.title}</span>
          <span className="ml-1.5 text-xs text-slate-400">
            {[row.module, row.client, showPerson ? row.person : "", row.phase].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex shrink-0 items-baseline gap-2 text-xs">
          {badge && (
            <span className={(row.open && lateOpen.length) || (!row.open && lateClosed.length) ? "font-semibold text-[#9a3412]" : "text-slate-500"}>
              {badge}
            </span>
          )}
          <span className="text-slate-500">{projectStatus(row)}</span>
        </span>
      </button>

      {open && (
        <div className="mt-2 ml-5 space-y-2 rounded-lg border border-slate-100 bg-slate-50/60 p-3">
          <p className="text-xs text-slate-500">
            {row.start ? `Inicio: ${formatDate(row.start)} · ` : ""}
            Fecha estimada de cierre: {formatDate(row.deadline)}
            {row.closedAt ? ` · terminado el ${formatDate(row.closedAt)}` : " · sigue abierto"}
            {row.unmeasured ? " · debía cerrarse antes de que empezara la medición, así que no cuenta en el porcentaje" : ""}
            {" · "}
            <Link href={row.href || "/"} className="font-semibold text-brand-navy hover:underline">
              Abrir el proyecto →
            </Link>
          </p>

          {row.open ? (
            <>
              <TaskLines title="Tareas atrasadas" color={COLOR.vencida} list={lateOpen} project={row.title} />
              <TaskLines title="En espera de alguien más" color={COLOR.bloqueada} list={waiting} project={row.title} />
              <TaskLines
                title={lateOpen.length ? "Pendientes en plazo" : "Lo que falta para cerrarlo"}
                color={COLOR.por_vencer}
                list={pending}
                project={row.title}
              />
              {tasks.length === 0 && (
                <p className="text-sm italic text-slate-500">
                  No hay tareas abiertas de este proyecto en el CRM. Revisa en la ficha qué entregable o paso falta marcar.
                </p>
              )}
              {row.outcome === "vencida" && lateOpen.length === 0 && tasks.length > 0 && (
                <p className="text-xs text-slate-500">Ninguna tarea está vencida, pero el proyecto ya pasó su fecha de cierre.</p>
              )}
            </>
          ) : row.outcome === "tarde" ? (
            lateClosed.length ? (
              <TaskLines title="Tareas que se cerraron tarde" color={COLOR.tarde} list={lateClosed} project={row.title} />
            ) : (
              <p className="text-sm italic text-slate-500">No hay tareas registradas que se hayan cerrado tarde.</p>
            )
          ) : (
            <p className="text-sm text-slate-500">Se terminó a tiempo. Ya está en seguimiento.</p>
          )}

          {needsComment && <ProjectComment row={row} />}
        </div>
      )}
    </div>
  );
}

function TaskLines({ title, color, list, project }: { title: string; color: string; list: ProjectTask[]; project: string }) {
  if (list.length === 0) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {title} · {list.length}
      </p>
      <ul className="mt-0.5 space-y-1">
        {list.map((t) => (
          <li key={t.key} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 text-slate-700">
              <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: color }} />
              {taskTitle(t, project)}
              <span className="ml-1.5 text-xs text-slate-400">{t.person}</span>
              {t.waitingFor && <span className="ml-1.5 text-xs text-[#1d5fae]">⏸ depende de: {t.waitingFor}</span>}
            </span>
            <span className="shrink-0 text-xs text-slate-500">
              {t.open
                ? t.late
                  ? `Vencía el ${formatDate(t.deadline)} · ${diasHabiles(t.daysLate)}`
                  : t.deadline
                    ? `Vence el ${formatDate(t.deadline)}`
                    : "Sin fecha"
                : `Vencía el ${formatDate(t.deadline)} · se cerró el ${formatDate(t.closedAt)}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ProjectComment({ row }: { row: DashRow }) {
  return (
    <div className="max-w-3xl border-t border-slate-200 pt-2">
      <p className="text-[11px] font-semibold text-slate-400">Comentario del responsable</p>
      {row.canComment ? (
        <EditableField
          value={row.context}
          onSave={(v) => updateProjectContextAction(row.key, v)}
          multiline
          rows={2}
          placeholder="Contexto del proyecto (p. ej. el cliente movió la fecha de entrega)"
        />
      ) : row.context ? (
        <p className="text-sm text-slate-700">{row.context}</p>
      ) : (
        <p className="text-sm italic text-slate-400">Sin comentarios.</p>
      )}
      {row.context && row.contextBy && (
        <p className="text-[11px] text-slate-400">
          {row.contextBy}
          {row.contextAt ? ` · ${formatDate(mexicoDate(row.contextAt))}` : ""}
        </p>
      )}
    </div>
  );
}

/**
 * Cierre del mes: los proyectos cuya fecha estimada de cierre cae en el
 * mes, agrupados en terminados a tiempo, terminados con retraso y sin
 * terminar. Los terminados ya están en seguimiento.
 */
function MonthClose({
  period,
  isCurrent,
  rows,
  tasks,
  outcome,
  showPerson,
}: {
  period: string;
  isCurrent: boolean;
  rows: DashRow[];
  tasks: Record<string, ProjectTask[]>;
  outcome: DashOutcome | "";
  showPerson: boolean;
}) {
  const byDate = (a: DashRow, b: DashRow) => a.deadline.localeCompare(b.deadline);
  const onTime = rows.filter((r) => r.outcome === "a_tiempo").sort(byDate);
  const late = rows.filter((r) => r.outcome === "tarde").sort((a, b) => b.daysLate - a.daysLate || byDate(a, b));
  const unfinished = rows.filter((r) => r.outcome === "vencida").sort((a, b) => b.daysLate - a.daysLate || byDate(a, b));
  const pendingThisMonth = rows.filter((r) => r.outcome === "por_vencer").length;
  const show = (o: DashOutcome) => outcome === "" || outcome === o;
  const month = periodLabel(period);
  return (
    <Card
      title={`Cierre de ${month}`}
      subtitle={`Proyectos que debían cerrarse en ${month}: cuáles se terminaron a tiempo y cuáles no. Los terminados ya están en seguimiento.${
        isCurrent
          ? ` El mes sigue en curso${pendingThisMonth ? `: ${pendingThisMonth} ${pendingThisMonth === 1 ? "proyecto todavía está" : "proyectos todavía están"} en plazo` : ""}.`
          : ""
      }`}
    >
      {show("a_tiempo") && (
        <ProjectGroup
          title={`Terminados a tiempo · ${onTime.length}`}
          outcome="a_tiempo"
          rows={onTime}
          tasks={tasks}
          showPerson={showPerson}
          empty="Ningún proyecto del mes se ha terminado a tiempo todavía."
          open={outcome === "a_tiempo"}
        />
      )}
      {show("tarde") && (
        <ProjectGroup
          title={`Terminados con retraso · ${late.length}`}
          outcome="tarde"
          rows={late}
          tasks={tasks}
          showPerson={showPerson}
          empty="Ningún proyecto del mes se terminó con retraso."
          open={late.length > 0}
        />
      )}
      {show("vencida") && (
        <ProjectGroup
          title={`Sin terminar · ${unfinished.length}`}
          note="pasó su fecha y siguen abiertos"
          outcome="vencida"
          rows={unfinished}
          tasks={tasks}
          showPerson={showPerson}
          empty="Ningún proyecto del mes quedó sin terminar."
          open={unfinished.length > 0}
        />
      )}
    </Card>
  );
}
