import { addBusinessDays, addDays } from "./format";
import { CONSULTING_DEFAULT_OWNER, LOGISTICS_OWNER, PSYCHOMETRICS_OWNER } from "./constants";
import { businessDaysBetween, effectiveDeadline, mexicoToday } from "./productivity";

/**
 * Proyectos y sus fechas (04-dic-2026, pedido de dirección).
 *
 * La productividad ya no se mide por tareas sino por proyectos: una
 * capacitación, un team building, un proyecto de consultoría, una vacante
 * o una solicitud de psicometría. Cada uno tiene fecha de inicio, fecha
 * estimada de cierre y fecha real de cierre:
 *
 *  - Capacitación / team building: inicia en su primera sesión y debe
 *    cerrarse 2 días hábiles después de la última. Se cierra cuando ya se
 *    enviaron los entregables (manual, constancias, insignias, DC-3,
 *    encuesta e informe); de ahí pasa a "En seguimiento" (días 20 y 30),
 *    que ya no cuenta para el indicador.
 *  - Consultoría: inicio y cierre estimado se capturan al dar de alta el
 *    proyecto. Se cierra al enviar los entregables finales.
 *  - Reclutamiento: el cierre estimado lo captura el reclutador. Se cierra
 *    con "Ingreso confirmado"; de ahí entra en seguimiento (garantía).
 *  - Psicometría: inicia con la requisición y la entrega vence 5 días
 *    hábiles después. Se cierra al entregar el último reporte.
 *
 * Estados (decisión de Oli, 04-dic-2026):
 *  - A tiempo: se cerró en su fecha o antes.
 *  - Con retraso: ya se cerró, pero después de su fecha.
 *  - Vencido: pasó su fecha y sigue abierto.
 *  - En plazo: sigue abierto y todavía no llega su fecha.
 *
 * Este archivo es lógica pura (sin Supabase) para poder probarla aparte.
 */

/** Los proyectos que debían cerrarse antes de este día no entran al indicador. */
export const PROJECTS_START = "2026-12-04";

/** Capacitación: días hábiles después de la última sesión para enviar entregables. */
export const TRAINING_CLOSE_DAYS = 2;
/** Psicometría: días hábiles desde el inicio para entregar los reportes. */
export const PSYCHOMETRIC_DELIVERY_DAYS = 5;
/** Reclutamiento: días hábiles desde la requisición para enviar la terna. */
export const TERNA_DAYS = 10;

/** Entregables que cierran una capacitación (ninguno puede seguir "Pendiente"). */
export const TRAINING_CLOSE_FIELDS = [
  "envio_manual",
  "envio_constancias",
  "envio_insignias",
  "envio_dc3",
  "encuesta_participantes",
  "informe_encuesta",
] as const;

/** Un team building se cierra con la encuesta al cliente contratante. */
export const TEAM_BUILDING_CLOSE_FIELDS = ["encuesta_final"] as const;

export const DIVISION_TRAININGS = "Capacitaciones";
export const DIVISION_TEAM_BUILDINGS = "Team buildings";
export const DIVISION_CONSULTING = "Consultoría";
export const DIVISION_RECRUITMENT = "Reclutamiento";
export const DIVISION_PSYCHOMETRICS = "Psicometría";

export type ProjectState = "abierto" | "cerrado" | "excluido";

export type ProjectInfo = {
  /** "cap-<id>", "cons-<id>", "recl-<id>" o "psic-<id>". */
  key: string;
  id: string;
  division: string;
  name: string;
  client: string;
  /** Quien lleva el proyecto (a quien se le avisa junto con Logística). */
  owner: string;
  href: string;
  phase: string;
  start: string | null;
  /** Fecha estimada de cierre. */
  due: string | null;
  closedAt: string | null;
  state: ProjectState;
};

export type ProjectOutcome = "a_tiempo" | "tarde" | "vencida" | "por_vencer" | "sin_fecha" | "previa" | "excluida";

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const d = (v: unknown): string | null => (typeof v === "string" && v ? v.slice(0, 10) : null);

// ---------------- Capacitaciones y team buildings ----------------

type SessionLike = { session_date: string | null; status: string };

export function trainingDates(sessions: SessionLike[] | null | undefined): { first: string | null; last: string | null } {
  const dates = (sessions ?? [])
    .filter((x) => x.status !== "Cancelada" && x.session_date)
    .map((x) => x.session_date as string)
    .sort();
  return { first: dates[0] ?? null, last: dates[dates.length - 1] ?? null };
}

/** Fecha estimada de cierre de una capacitación: última sesión + 2 días hábiles. */
export function trainingDue(sessions: SessionLike[] | null | undefined): string | null {
  const { last } = trainingDates(sessions);
  return last ? addBusinessDays(last, TRAINING_CLOSE_DAYS) : null;
}

export function trainingCloseFields(kind: unknown): readonly string[] {
  return kind === "Team building" ? TEAM_BUILDING_CLOSE_FIELDS : TRAINING_CLOSE_FIELDS;
}

/** Entregables que siguen pendientes (vacío = el proyecto ya se puede cerrar). */
export function trainingPendingDeliveries(t: Row): string[] {
  return trainingCloseFields(t.kind).filter((f) => t[f] === "Pendiente");
}

/** Le queda alguna sesión por impartir que todavía no tiene fecha. */
export function hasUndatedSessions(sessions: SessionLike[] | null | undefined): boolean {
  return (sessions ?? []).some((x) => !x.session_date && x.status !== "Cancelada" && x.status !== "Impartida");
}

/**
 * Ya terminó de hecho: pasó su última sesión, no quedan sesiones sin fecha
 * y no hay entregables pendientes. Un diplomado se entrega módulo por
 * módulo: sin revisar las sesiones sin fecha se cerraba a la mitad
 * (Proesmma, 04-dic-2026).
 */
export function trainingDelivered(t: Row & { sessions?: SessionLike[] | null }, today: string): boolean {
  const { last } = trainingDates(t.sessions);
  return !!last && last <= today && !hasUndatedSessions(t.sessions) && trainingPendingDeliveries(t).length === 0;
}

export function trainingProject(
  t: Row & { sessions?: SessionLike[] | null; clients?: { company?: string } | null },
  today: string = mexicoToday()
): ProjectInfo {
  const { first, last } = trainingDates(t.sessions);
  const status = s(t.status);
  const isTB = t.kind === "Team building";
  // Si ya pasó la última sesión y no queda ningún entregable pendiente, el
  // proyecto está cerrado aunque nadie haya sellado la fecha (por ejemplo,
  // todo se envió antes de la última sesión): cuenta como cerrado ese día.
  const delivered = trainingDelivered(t, today);
  const closedAt = d(t.closed_at) ?? (delivered && status !== "En seguimiento" && status !== "Finalizada" ? last : null);
  const closed = !!closedAt || status === "En seguimiento" || status === "Finalizada";
  // Ya pasó la última sesión con fecha y falta agendar otra: todavía no se
  // sabe cuándo cierra (no está atrasada, le falta la fecha)
  const unscheduled = !closed && !!last && last <= today && hasUndatedSessions(t.sessions);
  return {
    key: `cap-${s(t.id)}`,
    id: s(t.id),
    division: isTB ? DIVISION_TEAM_BUILDINGS : DIVISION_TRAININGS,
    name: s(t.short_name),
    client: s(t.clients?.company),
    owner: s(t.internal_owner).trim() || LOGISTICS_OWNER,
    href: `/capacitaciones/${s(t.id)}`,
    phase: status,
    start: first,
    due: unscheduled ? null : trainingDue(t.sessions),
    closedAt,
    // Una propuesta todavía no es un proyecto en marcha
    state: status === "Cancelada" || status === "Propuesta" ? "excluido" : closed ? "cerrado" : "abierto",
  };
}

// ---------------- Consultoría ----------------

export function consultingProject(p: Row & { clients?: { company?: string } | null }): ProjectInfo {
  const status = s(p.status);
  const closedAt = d(p.closed_at);
  const closed = !!closedAt || status === "Finalizado";
  return {
    key: `cons-${s(p.id)}`,
    id: s(p.id),
    division: DIVISION_CONSULTING,
    name: s(p.name),
    client: s(p.clients?.company),
    owner: s(p.leader).trim() || s(p.internal_owner).trim() || CONSULTING_DEFAULT_OWNER,
    href: `/consultoria/${s(p.id)}`,
    phase: status,
    start: d(p.start_date) ?? d(p.kickoff_date),
    due: d(p.estimated_close),
    closedAt,
    state: status === "Cancelado" ? "excluido" : closed ? "cerrado" : "abierto",
  };
}

// ---------------- Reclutamiento ----------------

/** Fecha de terna: 10 días hábiles después de la requisición (más lo que estuvo pausada). */
export function ternaDue(v: Row): string | null {
  const ref = d(v.requisition_at);
  if (!ref) return null;
  const paused = typeof v.paused_days === "number" ? v.paused_days : 0;
  return addBusinessDays(addDays(ref, paused), TERNA_DAYS);
}

export function vacancyProject(v: Row & { clients?: { company?: string } | null }): ProjectInfo {
  const status = s(v.status);
  const closedAt = d(v.closed_at);
  const closed = !!closedAt || status === "En garantía" || status === "Cerrada";
  return {
    key: `recl-${s(v.id)}`,
    id: s(v.id),
    division: DIVISION_RECRUITMENT,
    name: s(v.position),
    client: s(v.clients?.company),
    owner: s(v.recruiter).trim() || s(v.internal_owner).trim(),
    href: `/reclutamiento/${s(v.id)}`,
    phase: status,
    start: d(v.requisition_at),
    due: d(v.estimated_close),
    closedAt,
    state: status === "Cancelada" || status === "Pausada" ? "excluido" : closed ? "cerrado" : "abierto",
  };
}

// ---------------- Psicometría ----------------

export function psychometricStart(r: Row): string | null {
  return d(r.requisition_at) ?? d(r.created_at);
}

/** Fecha límite de entrega: 5 días hábiles después del inicio. */
export function psychometricDue(r: Row): string | null {
  const start = psychometricStart(r);
  return start ? addBusinessDays(start, PSYCHOMETRIC_DELIVERY_DAYS) : null;
}

type PersonLike = { status: string; delivered_at: string | null };

export function psychometricProject(
  r: Row & { people?: PersonLike[] | null; clients?: { company?: string } | null }
): ProjectInfo {
  const status = s(r.status);
  const delivered = (r.people ?? [])
    .filter((p) => p.status !== "Cancelada" && p.delivered_at)
    .map((p) => (p.delivered_at as string).slice(0, 10))
    .sort();
  const closed = status === "Entregada";
  return {
    key: `psic-${s(r.id)}`,
    id: s(r.id),
    division: DIVISION_PSYCHOMETRICS,
    name: s(r.title),
    client: s(r.clients?.company),
    owner: s(r.evaluator).trim() || PSYCHOMETRICS_OWNER,
    href: `/psicometria/${s(r.id)}`,
    phase: status,
    start: psychometricStart(r),
    due: psychometricDue(r),
    // Se cierra con la última entrega
    closedAt: closed ? delivered[delivered.length - 1] ?? null : null,
    state: status === "Cancelada" || status === "Pausada" ? "excluido" : closed ? "cerrado" : "abierto",
  };
}

// ---------------- Tareas de cada proyecto ----------------

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TASK_PREFIX = new RegExp(`^(cons|recl|psic)-(${UUID})`, "i");

/**
 * A qué proyecto pertenece una tarea de la bitácora (misma llave que
 * ProjectInfo.key): las de capacitaciones y team buildings traen
 * training_id; las de consultoría, reclutamiento y psicometría llevan el id
 * del proyecto en su clave ("cons-<id>-…"). Marketing y tareas propias no
 * pertenecen a ningún proyecto ("").
 */
export function projectKeyOfTask(t: { task_key: string; training_id?: string | null }): string {
  if (t.training_id) return `cap-${t.training_id}`;
  const m = TASK_PREFIX.exec(t.task_key);
  return m ? `${m[1].toLowerCase()}-${m[2].toLowerCase()}` : "";
}

// ---------------- Estado del proyecto ----------------

export function projectOutcome(p: ProjectInfo, today: string): ProjectOutcome {
  if (p.state === "excluido") return "excluida";
  // Cerrado antes de que el CRM sellara fechas de cierre
  if (p.state === "cerrado" && !p.closedAt) return "previa";
  if (!p.due) return p.state === "cerrado" ? "previa" : "sin_fecha";
  if (p.due < PROJECTS_START) return "previa";
  const limit = effectiveDeadline(p.due);
  if (p.state === "cerrado") return (p.closedAt as string) <= limit ? "a_tiempo" : "tarde";
  return today <= limit ? "por_vencer" : "vencida";
}

/**
 * Pasó su fecha y sigue abierto, aunque debiera haberse cerrado antes de
 * que empezara la medición. Esos no cuentan para el porcentaje (siguen
 * siendo "previa"), pero sí se ven como atrasados mientras estén abiertos.
 */
export function isOverdue(p: ProjectInfo, today: string): boolean {
  return p.state === "abierto" && !!p.due && today > effectiveDeadline(p.due);
}

/** Días hábiles de retraso (cerrado tarde, o abierto y vencido). */
export function projectDaysLate(p: ProjectInfo, today: string): number {
  if (!p.due) return 0;
  const end = p.state === "cerrado" ? p.closedAt ?? today : today;
  return businessDaysBetween(effectiveDeadline(p.due), end);
}

export type ProjectAlert = {
  level: "vencido" | "retraso" | "sin_fecha" | "por_vencer" | "a_tiempo";
  title: string;
  detail: string;
};

const dias = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;

/** Lo que la ficha del proyecto dice de sus fechas (null si no hay nada que decir). */
export function projectAlert(p: ProjectInfo, today: string, fmt: (iso: string | null) => string): ProjectAlert | null {
  const o = projectOutcome(p, today);
  if (isOverdue(p, today)) {
    return {
      level: "vencido",
      title: "Proyecto vencido",
      detail: `Debía cerrarse el ${fmt(effectiveDeadline(p.due as string))} y sigue abierto (${dias(projectDaysLate(p, today))} de atraso).`,
    };
  }
  if (o === "tarde") {
    return {
      level: "retraso",
      title: "Se cerró con retraso",
      detail: `Debía cerrarse el ${fmt(effectiveDeadline(p.due as string))} y se cerró el ${fmt(p.closedAt)} (${dias(projectDaysLate(p, today))} después).`,
    };
  }
  if (o === "sin_fecha") {
    return {
      level: "sin_fecha",
      title: "Falta la fecha estimada de cierre",
      detail: "Sin esa fecha el proyecto no entra a Productividad ni puede avisar si se atrasa.",
    };
  }
  if (o === "por_vencer") {
    return { level: "por_vencer", title: "En plazo", detail: `Debe cerrarse a más tardar el ${fmt(effectiveDeadline(p.due as string))}.` };
  }
  if (o === "a_tiempo") {
    return { level: "a_tiempo", title: "Se cerró a tiempo", detail: `Se cerró el ${fmt(p.closedAt)}; su fecha era el ${fmt(effectiveDeadline(p.due as string))}.` };
  }
  return null;
}
