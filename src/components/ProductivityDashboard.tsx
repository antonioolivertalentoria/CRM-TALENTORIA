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
} from "@/lib/productivity";

/**
 * Dashboard de productividad. Desde el 04-dic-2026 se mide por PROYECTOS
 * (una capacitación, un reclutamiento, una consultoría…), no por tareas:
 * indicadores, qué proyectos van a tiempo y cuáles retrasados, tendencia,
 * desglose por persona y por división, acuerdos del mes por persona y el
 * detalle de proyectos. Lo único que sigue por tareas es la gráfica
 * "Tareas por semana". Todo responde a los mismos filtros (persona,
 * división y estado). La paleta de estados vive en lib/productivity.ts
 * (la comparte el reporte en PDF).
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

export function ProductivityDashboard({
  rows,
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
  /** Tareas de la bitácora: solo para la gráfica "Tareas por semana". */
  taskRows: DashRow[];
  /** Proyectos abiertos sin fecha estimada de cierre. */
  undated: { key: string; title: string; module: string; person: string; href: string }[];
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
    () => [...new Set(rows.map((r) => r.module || "Otros"))].sort((a, b) => a.localeCompare(b, "es")),
    [rows]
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
  const undatedScoped = undated.filter((u) => (!person || u.person === person) && (!module || u.module === module));
  const onTime = monthRows.filter((r) => r.outcome === "a_tiempo" || r.outcome === "por_vencer");
  const delayed = monthRows
    .filter((r) => r.outcome === "tarde" || r.outcome === "vencida")
    .sort((a, b) => b.daysLate - a.daysLate);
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

  const byPerson = people.map((p) => ({
    label: p,
    counts: countRows(rows.filter((r) => r.period === period && r.person === p && (!module || (r.module || "Otros") === module))),
  }));
  const byModule = modules.map((m) => ({
    label: m,
    counts: countRows(monthRows.filter((r) => (r.module || "Otros") === m)),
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
          <ReportButton period={period} person={person} module={module} />
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <HeroTile pct={pct} prevPct={prevPct} prevLabel={prevPeriod ? shortPeriodLabel(prevPeriod) : ""} counts={counts} target={target} trend={trend} />
        <StatTile
          label="Proyectos del mes"
          value={total(counts)}
          note={`${counts.por_vencer} en plazo`}
          active={outcome === ""}
          onClick={() => setOutcome("")}
        />
        <StatTile
          label={LABEL.a_tiempo}
          value={counts.a_tiempo}
          note="Cerrados en su fecha o antes"
          swatch={COLOR.a_tiempo}
          active={outcome === "a_tiempo"}
          onClick={() => setOutcome(outcome === "a_tiempo" ? "" : "a_tiempo")}
        />
        <StatTile
          label={LABEL.tarde}
          value={counts.tarde}
          note={avgLate !== null ? `Retraso promedio: ${avgLate} ${avgLate === 1 ? "día hábil" : "días hábiles"}` : "Cerrados después de su fecha"}
          swatch={COLOR.tarde}
          active={outcome === "tarde"}
          onClick={() => setOutcome(outcome === "tarde" ? "" : "tarde")}
        />
        <StatTile
          label={LABEL.vencida}
          value={counts.vencida}
          note="Abiertos después de su fecha"
          swatch={COLOR.vencida}
          active={outcome === "vencida"}
          onClick={() => setOutcome(outcome === "vencida" ? "" : "vencida")}
        />
      </div>

      {/* Qué proyectos van a tiempo y cuáles retrasados */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          title={`Van a tiempo · ${onTime.length}`}
          subtitle="Cerrados en su fecha, o abiertos que todavía están en plazo."
        >
          <ProjectNames rows={onTime} showPerson={teamView} empty="Ningún proyecto del mes va a tiempo todavía." />
        </Card>
        <Card
          title={`Van retrasados · ${delayed.length}`}
          subtitle="Vencidos (pasó su fecha y siguen abiertos) y cerrados con retraso."
        >
          <ProjectNames rows={delayed} showPerson={teamView} empty="Ningún proyecto del mes va retrasado." />
        </Card>
      </div>

      {undatedScoped.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-semibold">
            {plural(undatedScoped.length, "proyecto abierto no tiene", "proyectos abiertos no tienen")} fecha estimada de
            cierre, así que todavía no se pueden medir:
          </p>
          <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
            {undatedScoped.slice(0, 12).map((u) => (
              <li key={u.key}>
                <Link href={u.href} className="underline hover:text-brand-navy">
                  {u.title}
                </Link>{" "}
                <span className="text-xs text-amber-700">
                  ({u.module}
                  {teamView ? ` · ${u.person}` : ""})
                </span>
              </li>
            ))}
            {undatedScoped.length > 12 && <li className="text-xs">y {undatedScoped.length - 12} más</li>}
          </ul>
        </div>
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
          <Card title="Por persona" subtitle="Clic en una persona para ver su detalle.">
            <Legend />
            <StackedRows rows={byPerson} onPick={(p) => setPerson(p)} empty="Sin proyectos en este periodo." />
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
        <Card title="Por división" subtitle="Clic en una división para filtrar.">
          <Legend />
          <StackedRows rows={byModule} onPick={(m) => setModule(m === module ? "" : m)} empty="Sin proyectos en este periodo." />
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

      <TaskList rows={monthRows} outcome={outcome} setOutcome={setOutcome} showPerson={teamView} />

      {teamView && (
        <details className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <summary className="cursor-pointer text-sm font-semibold text-brand-navy">Ver resumen en tabla</summary>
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
function ReportButton({ period, person, module }: { period: string; person: string; module: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const who = person ? `de ${person.split(" ")[0]}` : "del equipo";

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const qs = new URLSearchParams({ mes: period });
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
        title={`PDF del mes ${person ? `de ${person}` : "de todo el equipo"}${module ? ` en ${module}` : ""}`}
        className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-brand-cyan to-brand-magenta px-4 py-1.5 text-sm font-semibold text-white shadow transition hover:opacity-90 disabled:opacity-60"
      >
        {busy ? "Generando…" : `📄 Generar reporte ${who}`}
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

/** Lista corta de proyectos con su fecha (para "van a tiempo / van retrasados"). */
function ProjectNames({ rows, showPerson, empty }: { rows: DashRow[]; showPerson: boolean; empty: string }) {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return <p className="text-sm italic text-slate-400">{empty}</p>;
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <div>
      <ul className="divide-y divide-slate-100">
        {shown.map((r) => (
          <li key={r.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
            <span className="min-w-0">
              <span className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: COLOR[r.outcome] }} />
              <Link href={r.href} className="text-sm font-medium text-slate-800 hover:text-brand-cyan hover:underline">
                {r.title}
              </Link>
              <span className="ml-1.5 text-xs text-slate-400">
                {[r.module, r.client, showPerson ? r.person : ""].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 text-xs text-slate-500">
              {r.outcome === "vencida"
                ? `Vencido · ${r.daysLate} ${r.daysLate === 1 ? "día hábil" : "días hábiles"}`
                : r.outcome === "tarde"
                  ? `Cerró ${r.daysLate} ${r.daysLate === 1 ? "día hábil" : "días hábiles"} tarde`
                  : r.outcome === "a_tiempo"
                    ? `Cerrado el ${formatDate(r.closedAt)}`
                    : `Cierra el ${formatDate(r.deadline)}`}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > 8 && (
        <button type="button" onClick={() => setAll(!all)} className="mt-2 text-sm font-medium text-brand-navy hover:underline">
          {all ? "Ver menos" : `Ver los ${rows.length}`}
        </button>
      )}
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
}: {
  rows: { label: string; counts: Counts }[];
  onPick?: (label: string) => void;
  empty: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ x: number; y: number; label: string; o: DashOutcome; n: number; tot: number } | null>(null);
  const visible = rows.filter((r) => total(r.counts) > 0);
  const max = Math.max(1, ...visible.map((r) => total(r.counts)));
  if (visible.length === 0) return <p className="text-sm italic text-slate-400">{empty}</p>;

  return (
    <div ref={boxRef} className="relative space-y-2" onPointerLeave={() => setTip(null)}>
      {visible.map((r) => {
        const tot = total(r.counts);
        const pct = pctOf(r.counts);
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
                {PROJECT_OUTCOMES.filter((o) => r.counts[o] > 0).map((o, i, arr) => (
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
            </span>
          </button>
        );
      })}
      {tip && (
        <Tooltip x={tip.x} y={tip.y}>
          <p className="mb-1 font-semibold text-slate-700">{tip.label}</p>
          <TipRow color={COLOR[tip.o]} label={LABEL[tip.o]} value={tip.n} />
          <TipRow label="Total del mes" value={tip.tot} />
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

const ORDER: Record<DashOutcome, number> = { vencida: 0, tarde: 1, bloqueada: 2, por_vencer: 3, a_tiempo: 4 };

function TaskList({
  rows,
  outcome,
  setOutcome,
  showPerson,
}: {
  rows: DashRow[];
  outcome: DashOutcome | "";
  setOutcome: (o: DashOutcome | "") => void;
  showPerson: boolean;
}) {
  const [limit, setLimit] = useState(30);
  const list = rows
    .filter((r) => !outcome || r.outcome === outcome)
    .sort((a, b) => ORDER[a.outcome] - ORDER[b.outcome] || a.deadline.localeCompare(b.deadline));
  const counts = countRows(rows);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-brand-navy">Proyectos del mes</h2>
          <p className="text-xs text-slate-400">
            Según su fecha estimada de cierre. Primero los que requieren seguimiento. Clic en un estado para filtrar.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PROJECT_OUTCOMES.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={outcome === o}
              onClick={() => setOutcome(outcome === o ? "" : o)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                outcome === o ? "border-brand-navy bg-brand-navy text-white" : "border-slate-200 text-slate-600 hover:border-brand-cyan"
              }`}
            >
              <span className="inline-block h-2 w-2 rounded-sm" style={{ background: COLOR[o] }} />
              {LABEL[o]} · {counts[o]}
            </button>
          ))}
        </div>
      </div>

      {list.length === 0 ? (
        <p className="mt-4 text-sm italic text-slate-400">No hay proyectos con estos filtros.</p>
      ) : (
        <div className="mt-4 divide-y divide-slate-100">
          {list.slice(0, limit).map((r) => (
            <TaskItem key={r.key} row={r} showPerson={showPerson} />
          ))}
        </div>
      )}
      {list.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + 30)}
          className="mt-3 text-sm font-medium text-brand-navy hover:underline"
        >
          Ver más ({list.length - limit} restantes)
        </button>
      )}
    </section>
  );
}

function TaskItem({ row, showPerson }: { row: DashRow; showPerson: boolean }) {
  const needsComment = row.outcome === "tarde" || row.outcome === "vencida";
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={row.href || "/"} className="text-sm font-medium text-slate-800 hover:text-brand-cyan hover:underline">
            {row.title}
          </Link>
          <p className="text-xs text-slate-400">
            {[showPerson ? row.person : "", row.module, row.client, row.phase].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200 px-2 py-0.5 text-xs font-medium text-slate-600">
          <span className="inline-block h-2 w-2 rounded-sm" style={{ background: COLOR[row.outcome] }} />
          {LABEL[row.outcome]}
          {row.daysLate > 0 ? ` · ${row.daysLate} ${row.daysLate === 1 ? "día hábil" : "días hábiles"}` : ""}
        </span>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {row.start ? `Inicio: ${formatDate(row.start)} · ` : ""}
        Cierre estimado: {formatDate(row.deadline)}
        {row.closedAt ? ` · cerrado el ${formatDate(row.closedAt)}` : row.outcome !== "por_vencer" ? " · sigue abierto" : ""}
      </p>
      {needsComment && (
        <div className="mt-2 max-w-3xl">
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
      )}
    </div>
  );
}
