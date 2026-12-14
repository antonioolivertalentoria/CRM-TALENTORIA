import { formatDate } from "@/lib/format";
import { isMuted } from "@/lib/mail";
import { isWorkingDay } from "@/lib/marketing-flows";
import { addMonths, mexicoToday, monthOf, periodLabel } from "@/lib/productivity";
import { loadProductivity } from "@/lib/productivity-data";
import { buildMonthClosePdf, monthCloseSummary } from "@/lib/productivity-close-pdf";

/**
 * Reporte de cierre de mes por correo (14-dic-2026, pedido de Oli para Ari:
 * "al final del mes sí debe haber un reporte de qué proyectos se terminaron
 * a tiempo y cuáles no"). El cron diario lo manda el PRIMER DÍA HÁBIL de
 * cada mes (sin fines de semana ni festivos de ley) con el PDF del mes
 * anterior adjunto. Como el cron corre una vez al día, sale una sola vez.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

const APP_URL = "https://crm-talentoria.vercel.app";

/** Quién recibe el cierre de mes. */
export const MONTH_CLOSE_RECIPIENTS = ["ariannaevora@talentoria.com"];

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Primer día hábil del mes de `iso`. */
export function firstWorkingDayOfMonth(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  for (let d = 1; d <= 10; d++) {
    const day = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (isWorkingDay(day)) return day;
  }
  return iso;
}

async function loadLogo(): Promise<Uint8Array | null> {
  try {
    const res = await fetch(`${APP_URL}/logo-talentoria.png`, { signal: AbortSignal.timeout(4000) });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export async function sendMonthCloseReport(
  supabase: any,
  resendKey: string,
  from: string,
  { force = false, period: forcedPeriod }: { force?: boolean; period?: string } = {}
): Promise<string> {
  const today = mexicoToday();
  if (!force && today !== firstWorkingDayOfMonth(today)) return "cierre de mes: hoy no es el primer día hábil del mes";
  const to = MONTH_CLOSE_RECIPIENTS.filter((e) => !isMuted(e));
  if (to.length === 0) return "cierre de mes: sin destinatarios";

  const period = forcedPeriod ?? addMonths(monthOf(today), -1);
  // Lee como dirección (ve a todo el equipo); la llave de servicio ya no filtra
  const data = await loadProductivity(supabase, { id: "", email: to[0] }, period, today);
  if (data.readError) return `cierre de mes: no se pudo leer (${data.readError})`;

  const pdf = await buildMonthClosePdf({
    rows: data.rows,
    projectTasks: data.projectTasks,
    period,
    today,
    person: "",
    module: "",
    people: data.people,
    logo: await loadLogo(),
  });

  const s = monthCloseSummary(data.rows, period);
  const month = periodLabel(period);
  const names = (list: typeof s.list, detail: (r: (typeof s.list)[number]) => string) =>
    list.length
      ? `<ul style="padding-left:18px;margin:4px 0 12px;">${list
          .map((r) => `<li style="margin-bottom:4px;"><strong style="color:#16345f;">${esc(r.title)}</strong> <span style="color:#64748b;font-size:13px;">· ${esc(r.module)} · ${esc(r.person)} · ${detail(r)}</span></li>`)
          .join("")}</ul>`
      : `<p style="color:#94a3b8;font-size:13px;margin:4px 0 12px;">Ninguno.</p>`;
  const dias = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;
  const evaluated = s.counts.a_tiempo + s.counts.tarde + s.counts.vencida;

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;">
      <div style="height:6px;background:linear-gradient(to right,#00aeef,#e6007e);border-radius:3px;"></div>
      <h2 style="color:#16345f;">Cierre de ${month}</h2>
      <p style="color:#334155;">Así cerraron los proyectos que debían terminarse en ${month}:
      <strong>${s.pct === null ? "sin proyectos evaluados" : `${s.pct}% a tiempo`}</strong>${evaluated ? ` (${s.counts.a_tiempo} de ${evaluated})` : ""}.
      El detalle, con las tareas que se atrasaron, va en el PDF adjunto.</p>
      <h3 style="color:#9a3412;font-size:15px;margin-bottom:0;">Sin terminar (${s.unfinished.length})</h3>
      ${names([...s.unfinished].sort((a, b) => b.daysLate - a.daysLate), (r) => `${dias(r.daysLate)} de atraso`)}
      <h3 style="color:#b45309;font-size:15px;margin-bottom:0;">Terminados con retraso (${s.late.length})</h3>
      ${names([...s.late].sort((a, b) => b.daysLate - a.daysLate), (r) => `${dias(r.daysLate)} tarde`)}
      <h3 style="color:#006300;font-size:15px;margin-bottom:0;">Terminados a tiempo (${s.onTime.length})</h3>
      ${names(s.onTime, (r) => `terminado el ${formatDate(r.closedAt)}`)}
      <a href="${APP_URL}/productividad?mes=${period}" style="display:inline-block;background:#16345f;color:#fff;font-weight:bold;padding:10px 22px;border-radius:8px;text-decoration:none;margin-top:8px;">Abrir Productividad</a>
      <p style="color:#94a3b8;font-size:12px;margin-top:24px;">Este reporte llega solo el primer día hábil de cada mes. También se descarga cuando quieras con el botón «Cierre» de Productividad.</p>
    </div>`;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: `📊 Cierre de ${month}: ${s.pct === null ? "proyectos" : `${s.pct}% a tiempo`} — CRM Talentoría`,
      html,
      attachments: [{ filename: `cierre-de-mes-${period}.pdf`, content: Buffer.from(pdf).toString("base64") }],
    }),
  });
  return res.ok ? `cierre de mes ${period}: enviado a ${to.join(", ")}` : `cierre de mes: error ${res.status} ${await res.text()}`;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
