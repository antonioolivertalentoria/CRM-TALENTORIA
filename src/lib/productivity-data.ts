import { isDemoMode } from "@/lib/demo/mock";
import { addDays } from "@/lib/format";
import { projectDaysLate, projectOutcome } from "@/lib/projects";
import { loadProjectTracking, loadProjects } from "@/lib/projects-data";
import {
  NO_ASSIGNEE,
  OUTCOMES,
  PRODUCTIVITY_FULL_ACCESS,
  PROJECT_OUTCOMES,
  monthOf,
  addMonths,
  daysLate,
  effectiveDeadline,
  outcomeOf,
  periodOfRow,
  personOf,
  seesAllProductivity,
  type DashOutcome,
  type DashRow,
  type LedgerRow,
  type PersonAgreement,
} from "@/lib/productivity";

/**
 * Lectura para /productividad y su reporte en PDF: así los dos muestran
 * exactamente las mismas cifras. Desde el 04-dic-2026 el indicador sale de
 * los PROYECTOS (`rows`); la bitácora de tareas (`taskRows`) solo alimenta
 * la gráfica "Tareas por semana". RLS ya limita lo que cada
 * quien puede leer; aquí se aplica además la segunda llave (y es lo que
 * filtra en modo demo).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export const MONTHS_SHOWN = 6;

/** "?mes=2026-10" válido y no futuro; si no, el mes en curso. */
export function resolvePeriod(mes: unknown, current: string): string {
  return typeof mes === "string" && /^\d{4}-\d{2}$/.test(mes) && mes <= current ? mes : current;
}

/** Lee la bitácora en páginas de 1000 (límite de Supabase por consulta). */
async function readRows(supabase: any, from: string, to: string): Promise<{ rows: LedgerRow[]; error: string | null }> {
  const rows: LedgerRow[] = [];
  for (let start = 0; start < 50_000; start += 1000) {
    const { data, error } = await supabase
      .from("task_ledger")
      .select("*")
      .gte("deadline", from)
      .lt("deadline", to)
      .order("deadline")
      .range(start, start + 999);
    if (error) return { rows, error: error.message ?? "No se pudo leer la bitácora." };
    rows.push(...((data ?? []) as LedgerRow[]));
    if (!data || data.length < 1000) break;
  }
  return { rows, error: null };
}

export type ProductivityData = {
  /** Los seis meses de la tendencia; el último es `period`. */
  months: string[];
  seesAll: boolean;
  /** Nombre (perfil) de quien consulta. */
  me: string;
  /** Personas con proyectos o tareas, en orden alfabético; "Sin responsable" al final. */
  people: string[];
  /** Proyectos ya clasificados (a tiempo, con retraso, vencidos, en plazo). */
  rows: DashRow[];
  /** Tareas de la bitácora: solo para la gráfica "Tareas por semana". */
  taskRows: DashRow[];
  /** Proyectos abiertos sin fecha estimada de cierre (hay que capturarla). */
  undated: { key: string; title: string; module: string; person: string; href: string }[];
  /** Migración 030 corrida (comentarios y alertas por proyecto). */
  projectsReady: boolean;
  agreements: (PersonAgreement & { period: string })[];
  agreementsReady: boolean;
  /** Proyectos del periodo que no entran al indicador (para la nota al pie). */
  excluded: { person: string; module: string }[];
  /** Fecha de la primera anotación de la bitácora (inicio de la medición). */
  startedOn: string | null;
  /** Nombres de pila de quienes consultan la información del equipo. */
  directionNames: string[];
  readError: string | null;
};

export async function loadProductivity(
  supabase: any,
  user: { id: string; email?: string | null } | null,
  period: string,
  today: string
): Promise<ProductivityData> {
  const seesAll = seesAllProductivity(user?.email) || isDemoMode();

  const months = Array.from({ length: MONTHS_SHOWN }, (_, i) => addMonths(period, i - (MONTHS_SHOWN - 1)));
  // Margen de tres días: un vencimiento en fin de semana se recorre al mes siguiente
  const from = addDays(`${months[0]}-01`, -3);
  const to = `${addMonths(period, 1)}-01`;

  const [{ rows: allRows, error: readError }, { data: profilesData }, agreementsRes, { data: firstData }, projects, tracking] = await Promise.all([
    readRows(supabase, from, to),
    supabase.from("profiles").select("id, full_name, email"),
    supabase
      .from("productivity_agreements")
      .select("period, person, body, target_pct, updated_by, updated_at, acknowledged_at")
      .in("period", months),
    supabase.from("task_ledger").select("first_seen").order("first_seen").limit(1),
    loadProjects(supabase),
    loadProjectTracking(supabase),
  ]);

  const profiles = (profilesData ?? []) as { id: string; full_name: string; email: string }[];
  const me = profiles.find((p) => p.id === user?.id)?.full_name ?? "";
  const teamNames = new Set(profiles.map((p) => p.full_name));
  const directionNames = profiles
    .filter((p) => PRODUCTIVITY_FULL_ACCESS.includes((p.email ?? "").toLowerCase()))
    .map((p) => p.full_name.split(" ")[0]);
  const startedOn = ((firstData ?? []) as { first_seen: string }[])[0]?.first_seen ?? null;
  const agreementsReady = !agreementsRes.error;
  const agreements = (agreementsReady ? agreementsRes.data ?? [] : []) as (PersonAgreement & { period: string })[];

  // RLS ya filtra; esto es la segunda llave (y lo que aplica en modo demo)
  const visible = seesAll ? allRows : allRows.filter((r) => r.assignee === me);

  // ---- Tareas (bitácora): solo para "Tareas por semana" ----
  const taskRows: DashRow[] = [];
  for (const r of visible) {
    const p = periodOfRow(r);
    if (!p || !r.deadline) continue;
    const o = outcomeOf(r, today);
    if (!(OUTCOMES as string[]).includes(o)) continue;
    const person = personOf(r);
    taskRows.push({
      key: r.task_key,
      title: r.title,
      module: r.module,
      project: r.project,
      client: r.client,
      person,
      href: r.href,
      period: p,
      deadline: effectiveDeadline(r.deadline),
      closedAt: r.state === "cerrada" ? r.closed_at : null,
      open: r.state === "abierta",
      outcome: o as DashOutcome,
      daysLate: o === "tarde" || o === "vencida" ? daysLate(r, today) : 0,
      waitingFor: r.waiting_for,
      waitingSince: r.waiting_since,
      context: r.context,
      contextBy: r.context_by,
      contextAt: r.context_at,
      canComment: r.assignee === me || (seesAll && !teamNames.has(r.assignee)),
    });
  }

  // ---- Proyectos: de aquí sale el indicador ----
  const rows: DashRow[] = [];
  const excluded: { person: string; module: string }[] = [];
  const undated: ProductivityData["undated"] = [];
  for (const pr of projects) {
    const person = pr.owner.trim() || NO_ASSIGNEE;
    if (!seesAll && pr.owner !== me) continue;
    const o = projectOutcome(pr, today);
    if (o === "sin_fecha") {
      undated.push({ key: pr.key, title: pr.name, module: pr.division, person, href: pr.href });
      continue;
    }
    if (!pr.due) continue;
    const deadline = effectiveDeadline(pr.due);
    const p = monthOf(deadline);
    if (!months.includes(p)) continue;
    if (!(PROJECT_OUTCOMES as string[]).includes(o)) {
      // Cancelados y pausados no son "proyectos del mes"; los previos a la medición sí se avisan
      if (p === period && o === "previa") excluded.push({ person, module: pr.division });
      continue;
    }
    const track = tracking.byKey.get(pr.key);
    rows.push({
      key: pr.key,
      title: pr.name,
      module: pr.division,
      project: "",
      client: pr.client,
      person,
      href: pr.href,
      period: p,
      deadline,
      closedAt: pr.state === "cerrado" ? pr.closedAt : null,
      open: pr.state === "abierto",
      outcome: o as DashOutcome,
      daysLate: o === "tarde" || o === "vencida" ? projectDaysLate(pr, today) : 0,
      waitingFor: "",
      waitingSince: null,
      context: track?.context ?? "",
      contextBy: track?.context_by ?? "",
      contextAt: track?.context_at ?? null,
      canComment: tracking.ready && (pr.owner === me || (seesAll && !teamNames.has(pr.owner))),
      start: pr.start,
      phase: pr.phase,
    });
  }
  rows.sort((a, b) => a.deadline.localeCompare(b.deadline));

  // Personas en orden alfabético; "Sin responsable" al final
  const people = seesAll
    ? [...new Set([...rows, ...taskRows].map((r) => r.person))].sort((a, b) =>
        a === NO_ASSIGNEE ? 1 : b === NO_ASSIGNEE ? -1 : a.localeCompare(b, "es")
      )
    : [me];

  return {
    months,
    seesAll,
    me,
    people,
    rows,
    taskRows,
    undated,
    projectsReady: tracking.ready,
    agreements,
    agreementsReady,
    excluded,
    startedOn,
    directionNames,
    readError,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
