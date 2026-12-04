const MONTHS = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];
const DAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export function formatDate(iso: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  return `${DAYS[date.getDay()]} ${d} ${MONTHS[m - 1]} ${y}`;
}

const LONG_DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const LONG_MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** "2026-10-07" → "miércoles 7 de octubre". */
export function formatLongDate(iso: string | null): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  return `${LONG_DAYS[date.getDay()]} ${d} de ${LONG_MONTHS[m - 1]}`;
}

export function formatTime(t: string | null): string {
  if (!t) return "";
  return t.slice(0, 5);
}

export function todayISO(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

function toDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toISO(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${mm}-${dd}`;
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** Días naturales de `from` a `to` (negativo si `to` va antes). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

/** Suma días hábiles (salta sábados y domingos). */
export function addBusinessDays(iso: string, days: number): string {
  const d = toDate(iso);
  let remaining = days;
  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) remaining--;
  }
  return toISO(d);
}

/**
 * Fines de semana (pedido de Pao, 04-dic-2026): el equipo no trabaja sábado
 * ni domingo, así que ninguna tarea automática debe vencer esos días.
 *  - toFriday: lo que se prepara ANTES de un evento se recorre al viernes
 *    anterior (hay que tenerlo listo antes del fin de semana).
 *  - toMonday: lo que va DESPUÉS de un evento (seguimientos, plazos que
 *    corren desde una fecha) se recorre al lunes siguiente.
 * Entre semana las dos regresan la misma fecha.
 */
export function isWeekend(iso: string): boolean {
  const dow = toDate(iso).getDay();
  return dow === 0 || dow === 6;
}

export function toFriday(iso: string): string {
  const dow = toDate(iso).getDay();
  return dow === 6 ? addDays(iso, -1) : dow === 0 ? addDays(iso, -2) : iso;
}

export function toMonday(iso: string): string {
  const dow = toDate(iso).getDay();
  return dow === 6 ? addDays(iso, 2) : dow === 0 ? addDays(iso, 1) : iso;
}

/** "90" minutos → "1.5 h"; menos de una hora → "45 min". */
export function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${h % 1 === 0 ? h.toFixed(0) : h} h`;
}
