import {
  consultingProject,
  isOverdue,
  projectDaysLate,
  projectOutcome,
  psychometricProject,
  trainingProject,
  vacancyProject,
  type ProjectInfo,
} from "@/lib/projects";

/**
 * Lectura de todos los proyectos del CRM (capacitaciones, team buildings,
 * consultoría, reclutamiento y psicometría) con sus fechas, para
 * Productividad, el tablero y las alertas de atraso. Tolerante: un módulo
 * cuya tabla no exista simplemente no aporta proyectos.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

export type ProjectTracking = {
  project_key: string;
  alert_due: string | null;
  alert_sent_at: string | null;
  context: string;
  context_by: string;
  context_at: string | null;
};

async function safe(query: PromiseLike<{ data: any; error: any }>): Promise<any[]> {
  try {
    const { data, error } = await query;
    return error ? [] : (data ?? []);
  } catch {
    return [];
  }
}

export async function loadProjects(supabase: any): Promise<ProjectInfo[]> {
  const [trainings, consulting, vacancies, requests, people] = await Promise.all([
    safe(supabase.from("trainings").select("*, clients(id, company), sessions(session_date, status)")),
    safe(supabase.from("consulting_projects").select("*, clients(id, company)")),
    safe(supabase.from("recruitment_vacancies").select("*, clients(id, company)")),
    safe(supabase.from("psychometric_requests").select("*, clients(id, company)")),
    safe(supabase.from("psychometric_people").select("request_id, status, delivered_at")),
  ]);
  const peopleByRequest: Record<string, any[]> = {};
  for (const p of people) (peopleByRequest[p.request_id] ??= []).push(p);
  return [
    ...trainings.map((t) => trainingProject(t)),
    ...consulting.map((p) => consultingProject(p)),
    ...vacancies.map((v) => vacancyProject(v)),
    ...requests.map((r) => psychometricProject({ ...r, people: peopleByRequest[r.id] ?? [] })),
  ];
}

/** Alertas enviadas y comentarios por proyecto; `ready` = la migración 030 ya corrió. */
export async function loadProjectTracking(supabase: any): Promise<{ ready: boolean; byKey: Map<string, ProjectTracking> }> {
  try {
    const { data, error } = await supabase.from("project_tracking").select("*");
    if (error) return { ready: false, byKey: new Map() };
    return { ready: true, byKey: new Map(((data ?? []) as ProjectTracking[]).map((r) => [r.project_key, r])) };
  } catch {
    return { ready: false, byKey: new Map() };
  }
}

export type OverdueProject = ProjectInfo & { daysLate: number };

/**
 * Proyectos vencidos (pasó su fecha y siguen abiertos), primero los más
 * atrasados. Incluye los que vencieron antes de que empezara la medición.
 */
export function overdueProjects(projects: ProjectInfo[], today: string): OverdueProject[] {
  return projects
    .filter((p) => isOverdue(p, today))
    .map((p) => ({ ...p, daysLate: projectDaysLate(p, today) }))
    .sort((a, b) => b.daysLate - a.daysLate);
}

/** Proyectos abiertos sin fecha estimada de cierre (hay que capturarla). */
export function undatedProjects(projects: ProjectInfo[], today: string): ProjectInfo[] {
  return projects.filter((p) => projectOutcome(p, today) === "sin_fecha");
}
/* eslint-enable @typescript-eslint/no-explicit-any */
