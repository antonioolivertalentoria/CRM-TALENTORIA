import { LOGISTICS_OWNER } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { isMuted } from "@/lib/mail";
import { effectiveDeadline, mexicoToday } from "@/lib/productivity";
import { PROJECTS_START, trainingDates, trainingDelivered } from "@/lib/projects";
import { loadProjectTracking, loadProjects, overdueProjects } from "@/lib/projects-data";

/**
 * Alerta de proyecto vencido (04-dic-2026). Cuando un proyecto pasa su
 * fecha estimada de cierre y sigue abierto, sale UN solo correo a Paola
 * (Logística) y a quien lleva el proyecto, el día hábil siguiente a la
 * fecha incumplida. La alerta roja del CRM (ficha, tablero y Productividad)
 * no depende de este correo: se calcula en vivo y dura hasta que se cierra.
 *
 * "Una sola vez" se garantiza con project_tracking (migración 030): se
 * anota para qué fecha ya se avisó. Si después cambian la fecha y el
 * proyecto vuelve a vencerse, se avisa de nuevo. Sin esa tabla NO se envía
 * nada: sin memoria, el correo saldría todos los días.
 *
 * La corre el cron diario (/api/recordatorios) con la llave de servicio.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const APP_URL = "https://crm-talentoria.vercel.app";

type Profile = { full_name: string; email: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Barrido diario: capacitaciones que ya se cerraron de hecho (pasó su
 * última sesión y no queda sesión por agendar ni entregable pendiente) pero siguen "Confirmada"
 * o "En curso" porque nadie tocó la ficha después. Pasan a "En
 * seguimiento" (o "Finalizada" si ya no hay seguimientos) con su fecha de
 * cierre. El cierre normal lo hace syncTrainingClose al guardar un campo.
 */
export async function closeDeliveredTrainings(supabase: any): Promise<string[]> {
  const results: string[] = [];
  const today = mexicoToday();
  const { data, error } = await supabase.from("trainings").select("*, sessions(session_date, status)");
  if (error) return [`cierre de capacitaciones: ${error.message}`];
  for (const t of (data ?? []) as any[]) {
    if (t.status !== "Confirmada" && t.status !== "En curso") continue;
    const { last } = trainingDates(t.sessions);
    if (!trainingDelivered(t, today)) continue;
    const followUpsDone =
      t.kind === "Team building" || (t.seguimiento_20 !== "Pendiente" && t.seguimiento_30 !== "Pendiente");
    const status = followUpsDone ? "Finalizada" : "En seguimiento";
    let res = await supabase.from("trainings").update({ status, closed_at: t.closed_at ?? last }).eq("id", t.id);
    // Sin la migración 030 no existe closed_at: al menos se mueve el estado
    if (res.error) res = await supabase.from("trainings").update({ status }).eq("id", t.id);
    results.push(`cierre ${t.short_name}: ${res.error ? `error ${res.error.message}` : status}`);
  }
  return results;
}

export async function sendProjectAlerts(
  supabase: any,
  profiles: Profile[],
  resendKey: string,
  from: string
): Promise<{ sent: number; results: string[] }> {
  const results: string[] = [];
  const today = mexicoToday();
  // Solo en día hábil: el aviso es "el día hábil siguiente"
  if (effectiveDeadline(today) !== today) return { sent: 0, results: ["alertas de proyecto: hoy no es día hábil"] };

  const [projects, tracking] = await Promise.all([loadProjects(supabase), loadProjectTracking(supabase)]);
  if (!tracking.ready) {
    return { sent: 0, results: ["alertas de proyecto: falta la migración 030 (project_tracking); no se envía nada"] };
  }

  const emailOf = (name: string) => profiles.find((p) => p.full_name === name)?.email ?? "";
  let sent = 0;

  for (const pr of overdueProjects(projects, today)) {
    // Lo que venció antes de empezar la medición se ve en el CRM, sin correo
    if ((pr.due as string) < PROJECTS_START) continue;
    const due = effectiveDeadline(pr.due as string);
    if (tracking.byKey.get(pr.key)?.alert_due === due) continue; // ya se avisó de esta fecha

    const to = [...new Set([emailOf(LOGISTICS_OWNER), emailOf(pr.owner)].filter((e) => e && !isMuted(e)))];
    if (to.length > 0) {
      const dias = `${pr.daysLate} ${pr.daysLate === 1 ? "día hábil" : "días hábiles"}`;
      const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;">
        <div style="height:6px;background:#dc2626;border-radius:3px;"></div>
        <h2 style="color:#b91c1c;">⏰ Proyecto vencido</h2>
        <p style="color:#334155;"><strong style="color:#16345f;">${esc(pr.name)}</strong>${pr.client ? ` · ${esc(pr.client)}` : ""}<br/>
        <span style="color:#64748b;font-size:13px;">${esc(pr.division)}${pr.owner ? ` · lo lleva ${esc(pr.owner)}` : ""}${pr.phase ? ` · va en: ${esc(pr.phase)}` : ""}</span></p>
        <p style="color:#334155;">Debía cerrarse el <strong>${formatDate(due)}</strong> y sigue abierto (${dias} de atraso).</p>
        <a href="${APP_URL}${pr.href}" style="display:inline-block;background:#16345f;color:#fff;font-weight:bold;padding:10px 22px;border-radius:8px;text-decoration:none;margin-top:8px;">Abrir el proyecto</a>
        <p style="color:#94a3b8;font-size:12px;margin-top:24px;">Este aviso llega una sola vez por proyecto. La alerta sigue visible en el CRM hasta que el proyecto se cierre. Quien lo lleva puede anotar el contexto en Productividad.</p>
      </div>`;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to, subject: `⏰ Proyecto vencido: ${pr.name} — CRM Talentoría`, html }),
      });
      if (!res.ok) {
        // No se anota: mañana se vuelve a intentar
        results.push(`alerta ${pr.key}: error ${res.status} ${await res.text()}`);
        continue;
      }
      sent++;
    }

    const { error } = await supabase.from("project_tracking").upsert(
      {
        project_key: pr.key,
        module: pr.division,
        alert_due: due,
        alert_sent_at: new Date().toISOString(),
        alert_sent_to: to.join(", "),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "project_key" }
    );
    results.push(
      `alerta ${pr.key}: ${to.length ? `enviada a ${to.length}` : "sin destinatarios"}${error ? ` (no se pudo anotar: ${error.message})` : ""}`
    );
  }

  return { sent, results };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
