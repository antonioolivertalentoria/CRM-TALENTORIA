import { NextResponse } from "next/server";
import { isMuted } from "@/lib/mail";
import { createClient } from "@supabase/supabase-js";
import { computeTasks, customToComputed, sortByDue, type ComputedTask } from "@/lib/tasks";
import { computeConsultingTasks } from "@/lib/consulting-tasks";
import { computeRecruitmentTasks } from "@/lib/recruitment-tasks";
import { computeMarketingTasks } from "@/lib/marketing-tasks";
import { loadMarketingData } from "@/lib/marketing-data";
import { computePsychometricTasks } from "@/lib/psychometric-tasks";
import { loadPsychometricRequests } from "@/lib/psychometric-data";
import { todayISO, formatDate } from "@/lib/format";
import { fetchFacilitators, internalFacilitatorNames } from "@/lib/facilitators";
import { canSeeConsulting } from "@/lib/consulting-access";
import { canSeeRecruitment } from "@/lib/recruitment-access";
import { canSeePsychometrics } from "@/lib/psychometrics-access";
import { COMMERCIAL_OWNER } from "@/lib/constants";
import type { ReminderPrefs } from "@/lib/types";
import { syncTaskLedger } from "@/lib/task-ledger";
import { closeDeliveredTrainings, sendProjectAlerts } from "@/lib/project-alerts";
import { sendMonthCloseReport } from "@/lib/month-close-mail";

/**
 * Recordatorios diarios por correo (Vercel Cron, 8:00 am hora de Chihuahua).
 * Envía a cada persona un solo correo con sus tareas vencidas y para hoy,
 * respetando sus preferencias (activado/desactivado y tipos de tarea).
 *
 * Excepción: el/la comercial (COMMERCIAL_OWNER) solo recibía las tareas de
 * cierre y postventa que eran suyas (15-sep-2026; desde el 26-nov-2026 ya
 * no tiene ninguna, Logística le avisa por Slack). Antes le caían todos los
 * hitos del proceso —los propios y, peor, todos los pendientes sin dueño de
 * los cuatro módulos— y pidió enterarse únicamente de cuándo se cerró el
 * proyecto. Ver también withoutCommercial en src/lib/calendar.ts.
 * En Marketing sí recibe lo suyo (09-oct-2026): ahí es Dirección y aprueba
 * el plan del mes, las versiones finales y las páginas; sin aviso el flujo
 * se detiene en ella.
 *
 * Requiere en Vercel: SUPABASE_SERVICE_ROLE_KEY, RESEND_API_KEY, CRON_SECRET.
 * Sin RESEND_API_KEY responde sin enviar nada (modo apagado).
 */

export const dynamic = "force-dynamic";

const APP_URL = "https://crm-talentoria.vercel.app";

/** Lo que ya se avanzó en la tarea, si quedó marcada "En proceso"/"En espera". */
type ProgressInfo = { status: string; waiting_for: string; note: string };

function taskLine(
  t: ComputedTask,
  today: string,
  progress: Record<string, ProgressInfo> = {}
): string {
  const overdue = t.due && t.due < today;
  const p = progress[t.key];
  const progressLine = p
    ? `<br/><span style="color:#b45309;font-size:13px;">${p.status === "En espera" ? "⏸ En espera" : "🟡 En proceso"}${p.waiting_for ? ` — falta: ${p.waiting_for}` : ""}${p.note ? ` · Ya hiciste: ${p.note}` : ""}</span>`
    : "";
  return `<li style="margin-bottom:8px;">
    <strong style="color:${overdue ? "#dc2626" : "#16345f"};">${t.title}</strong><br/>
    <span style="color:#64748b;font-size:13px;">${t.trainingName}${t.clientName ? " · " + t.clientName : ""} — vence ${t.due ? formatDate(t.due) : "sin fecha"}${overdue ? " ⚠️ VENCIDA" : ""}</span>${progressLine}
  </li>`;
}

// Desde el 26-nov-2026 el comercial ya no tiene tareas de cierre ni de
// postventa: Logística le avisa por Slack (ver tasks.ts, aviso_comercial).

export async function GET(request: Request) {
  // Solo el cron de Vercel (o quien tenga el secreto) puede ejecutarlo
  const auth = request.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // Bitácora del reporte de productividad: al menos una vez al día, aunque
  // nadie haya movido nada (así se anotan las tareas que vencen solas).
  const ledger = await syncTaskLedger();

  const resendKey = process.env.RESEND_API_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!resendKey || !serviceKey) {
    return NextResponse.json({ sent: 0, reason: "Recordatorios no configurados (falta RESEND_API_KEY o SUPABASE_SERVICE_ROLE_KEY)" });
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { persistSession: false },
  });

  // Mantenimiento del registro de actividad: fuera los eventos de más de
  // 90 días, para que la tabla nunca crezca sin control. Best effort: si
  // la tabla no existe todavía, los recordatorios siguen su curso.
  try {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    await supabase.from("activity_log").delete().lt("created_at", cutoff);
  } catch {
    // sin consecuencias
  }

  const [
    { data: trainingsData, error: trainingsError },
    { data: profilesData, error: profilesError },
    { data: customData },
    facilitators,
    { data: requestsData },
    { data: consultingData },
    { data: cMilestonesData },
    { data: cInputsData },
    { data: cChangesData },
    { data: vacanciesData },
    { data: rCandidatesData },
    { data: progressData },
    { data: progressNotesData },
    marketingData,
    psychometricRequests,
  ] = await Promise.all([
    supabase.from("trainings").select("*, clients(id, company), sessions(*), materials(*)"),
    supabase.from("profiles").select("id, full_name, email, reminder_prefs"),
    supabase.from("custom_tasks").select("*, clients(id, company)").eq("status", "Pendiente"),
    fetchFacilitators(supabase),
    // Peticiones de team building y consultoría (tolerantes a migraciones faltantes)
    supabase.from("training_requests").select("*"),
    supabase.from("consulting_projects").select("*, clients(id, company)"),
    supabase.from("consulting_milestones").select("*"),
    supabase.from("consulting_inputs").select("*"),
    supabase.from("consulting_changes").select("*"),
    supabase.from("recruitment_vacancies").select("*, clients(id, company)"),
    supabase.from("recruitment_candidates").select("*"),
    // Avance de tareas (migración 016)
    supabase.from("task_progress").select("*"),
    supabase.from("task_progress_notes").select("*").order("created_at"),
    // Marketing (migración 021)
    loadMarketingData(supabase),
    // Psicometría (migración 028)
    loadPsychometricRequests(supabase),
  ]);

  // Estado de avance por tarea, con la última anotación de la bitácora
  const lastNoteByKey: Record<string, string> = {};
  for (const n of (progressNotesData ?? []) as { task_key: string; note: string }[]) {
    lastNoteByKey[n.task_key] = n.note;
  }
  const progressByKey: Record<string, ProgressInfo> = {};
  for (const pr of (progressData ?? []) as {
    task_key: string;
    status: string;
    waiting_for: string;
  }[]) {
    progressByKey[pr.task_key] = {
      status: pr.status,
      waiting_for: pr.waiting_for,
      note: lastNoteByKey[pr.task_key] ?? "",
    };
  }

  // Consultoría: proyectos con hitos/insumos/cambios para el motor de tareas
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const consultingProjects = ((consultingData ?? []) as any[]).map((pr) => ({
    ...pr,
    milestones: ((cMilestonesData ?? []) as any[]).filter((m) => m.project_id === pr.id),
    inputs: ((cInputsData ?? []) as any[]).filter((i) => i.project_id === pr.id),
    changes: ((cChangesData ?? []) as any[]).filter((c) => c.project_id === pr.id),
  }));
  /* eslint-enable @typescript-eslint/no-explicit-any */

  // Reclutamiento: vacantes con sus candidatos para el motor de tareas
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const vacancies = ((vacanciesData ?? []) as any[]).map((v) => ({
    ...v,
    candidates: ((rCandidatesData ?? []) as any[]).filter((c) => c.vacancy_id === v.id),
  }));
  /* eslint-enable @typescript-eslint/no-explicit-any */


  const requestsByTraining: Record<string, unknown[]> = {};
  for (const r of (requestsData ?? []) as { training_id: string }[]) {
    (requestsByTraining[r.training_id] ??= []).push(r);
  }
  const trainingsWithRequests = ((trainingsData ?? []) as { id: string }[]).map((t) => ({
    ...t,
    training_requests: requestsByTraining[t.id] ?? [],
  }));

  if (trainingsError || profilesError) {
    return NextResponse.json({
      sent: 0,
      error: trainingsError?.message ?? profilesError?.message,
      // Diagnóstico sin exponer secretos: largo y extremos de la llave recibida
      debug: {
        serviceKeyLength: serviceKey.length,
        serviceKeyStart: serviceKey.slice(0, 10),
        serviceKeyEnd: serviceKey.slice(-2),
      },
    });
  }

  const profiles = (profilesData ?? []) as {
    id: string;
    full_name: string;
    email: string;
    reminder_prefs: ReminderPrefs | null;
  }[];
  const internalNames = internalFacilitatorNames(profiles.map((p) => p.full_name), facilitators);
   
  const tasks = sortByDue([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...computeTasks(trainingsWithRequests as any, internalNames),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...computeConsultingTasks(consultingProjects as any),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...computeRecruitmentTasks(vacancies as any),
    ...computeMarketingTasks(marketingData),
    ...computePsychometricTasks(psychometricRequests),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ...customToComputed((customData ?? []) as any),
  ]);

  const today = todayISO();
  const from = process.env.REMINDER_FROM ?? "CRM Talentoría <crm@talentoriacursos.com>";
  let sent = 0;
  const results: string[] = [];

  // Proyectos vencidos: un solo correo a Paola y a quien lleva el proyecto
  let projectAlerts: { sent: number; results: string[] } = { sent: 0, results: [] };
  try {
    const closed = await closeDeliveredTrainings(supabase);
    projectAlerts = await sendProjectAlerts(supabase, profiles, resendKey, from);
    projectAlerts.results.unshift(...closed);
  } catch (e) {
    projectAlerts = { sent: 0, results: [`alertas de proyecto: error ${e instanceof Error ? e.message : String(e)}`] };
  }

  // Primer día hábil del mes: reporte de cierre del mes anterior a dirección
  let monthClose = "";
  try {
    monthClose = await sendMonthCloseReport(supabase, resendKey, from);
  } catch (e) {
    monthClose = `cierre de mes: error ${e instanceof Error ? e.message : String(e)}`;
  }

  for (const p of profiles) {
    if (isMuted(p.email)) {
      results.push(`${p.full_name}: sin correos (lib/mail.ts)`);
      continue;
    }
    const prefs = p.reminder_prefs ?? { enabled: true, kinds: [] };
    if (!prefs.enabled) {
      results.push(`${p.full_name}: recordatorios apagados`);
      continue;
    }
    const kinds = prefs.kinds ?? [];
    // El comercial no recibe hitos a media obra ni pendientes sin dueño de
    // otros módulos (del cierre se entera por Slack).
    const commercialOnlyClose = p.full_name === COMMERCIAL_OWNER;
    // Solo tareas vencidas o que vencen hoy, del tipo elegido,
    // asignadas a la persona o sin asignar
    const mine = tasks.filter(
      (t) =>
        (commercialOnlyClose
          ? t.assignee === p.full_name &&
            // En psicometría lo suyo (confirmar la información) frena el envío de pruebas
            (t.kind === "Marketing" || t.kind === "Psicometría")
          : t.assignee === p.full_name || !t.assignee) &&
        kinds.includes(t.kind) &&
        // Consultoría en estreno: sus tareas solo a quien ve el módulo
        (t.kind !== "Consultoría" || canSeeConsulting(p.email)) &&
        // Reclutamiento en construcción: igual, solo a quien lo ve
        (t.kind !== "Reclutamiento" || canSeeRecruitment(p.email)) &&
        // Psicometría en estreno: igual
        (t.kind !== "Psicometría" || canSeePsychometrics(p.email)) &&
        t.due !== null &&
        t.due <= today
    );
    if (mine.length === 0) {
      results.push(`${p.full_name}: sin tareas para hoy`);
      continue;
    }

    const overdueCount = mine.filter((t) => t.due! < today).length;
    const subject = `📋 Tienes ${mine.length} tarea${mine.length === 1 ? "" : "s"}${overdueCount ? ` (${overdueCount} vencida${overdueCount === 1 ? "" : "s"})` : ""} — CRM Talentoría`;

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
        <div style="height:6px;background:linear-gradient(to right,#00aeef,#e6007e);border-radius:3px;"></div>
        <h2 style="color:#16345f;">Hola, ${p.full_name.split(" ")[0]} 👋</h2>
        <p style="color:#334155;">Esto es lo que tienes pendiente hoy en el CRM de capacitaciones:</p>
        <ul style="padding-left:18px;">${mine.map((t) => taskLine(t, today, progressByKey)).join("")}</ul>
        <a href="${APP_URL}/tareas" style="display:inline-block;background:linear-gradient(to right,#00aeef,#e6007e);color:#fff;font-weight:bold;padding:10px 22px;border-radius:8px;text-decoration:none;margin-top:8px;">Abrir mis tareas</a>
        <p style="color:#94a3b8;font-size:12px;margin-top:24px;">Puedes apagar estos correos o elegir qué tipos recibir desde "Mis tareas" → 🔔 Recordatorios.</p>
      </div>`;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [p.email], subject, html }),
    });

    if (res.ok) {
      sent++;
      results.push(`${p.full_name}: enviado (${mine.length} tareas)`);
    } else {
      results.push(`${p.full_name}: error ${res.status} ${await res.text()}`);
    }
  }

  return NextResponse.json({ sent, results, projectAlerts, monthClose, ledger });
}
