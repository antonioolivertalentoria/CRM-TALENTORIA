import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { formatDate } from "./format";
import { clean, fit, wrap } from "./pdf-text";
import {
  OUTCOME_COLOR,
  countRows,
  mexicoDate,
  pctOf,
  periodLabel,
  type DashOutcome,
  type DashRow,
  type ProjectTask,
} from "./productivity";
import { PROJECTS_START } from "./projects";

/**
 * Reporte de cierre de mes (14-dic-2026, pedido de Oli para Ari): qué
 * proyectos del mes se terminaron a tiempo y cuáles no. Un proyecto
 * pertenece al mes de su fecha estimada de cierre (igual que en
 * Productividad). Trae, por proyecto retrasado o sin terminar, las tareas
 * que se atrasaron. Se descarga con el botón «Cierre» de /productividad y
 * el cron lo manda por correo el primer día hábil del mes siguiente.
 * Lógica pura (sin Supabase) para poder probarla fuera de Next.
 */

export type MonthCloseInput = {
  /** Proyectos ya clasificados (los de loadProductivity). */
  rows: DashRow[];
  projectTasks: Record<string, ProjectTask[]>;
  period: string;
  /** Hoy en México. */
  today: string;
  /** "" = todo el equipo. */
  person: string;
  /** "" = todas las divisiones. */
  module: string;
  /** Personas en orden alfabético. */
  people: string[];
  logo?: Uint8Array | null;
};

const PAGE: [number, number] = [612, 792]; // carta
const M = 40;
const W = PAGE[0] - M * 2;
const BOTTOM = M + 4;

function hex(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const NAVY = hex("#16345f");
const CYAN = hex("#00aeef");
const MAGENTA = hex("#e6007e");
const INK = hex("#1e293b");
const BODY = hex("#334155");
const MUTED = hex("#64748b");
const FAINT = hex("#94a3b8");
const RULE = hex("#e2e8f0");
const LATE_TEXT = hex("#9a3412");
const WHITE = rgb(1, 1, 1);
const OC = (o: DashOutcome) => hex(OUTCOME_COLOR[o]);

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function days(n: number): string {
  return `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;
}

function taskTitle(t: ProjectTask, project: string): string {
  const suffix = ` · ${project}`;
  return project && t.title.endsWith(suffix) ? t.title.slice(0, -suffix.length) : t.title;
}

/** Cifras del cierre (las usa también el correo del cron). */
export function monthCloseSummary(rows: DashRow[], period: string, person = "", module = "") {
  const list = rows.filter(
    (r) => r.period === period && (!person || r.person === person) && (!module || (r.module || "Otros") === module)
  );
  const counts = countRows(list);
  return {
    list,
    counts,
    pct: pctOf(counts),
    onTime: list.filter((r) => r.outcome === "a_tiempo"),
    late: list.filter((r) => r.outcome === "tarde"),
    unfinished: list.filter((r) => r.outcome === "vencida"),
    pending: list.filter((r) => r.outcome === "por_vencer"),
  };
}

export async function buildMonthClosePdf(input: MonthCloseInput): Promise<Uint8Array> {
  const { rows, projectTasks, period, today, person, module, people } = input;
  const current = today.slice(0, 7);
  const monthName = cap(periodLabel(period));
  const scopeName = person || "Todo el equipo";
  const moduleName = module || "Todas las divisiones";
  const s = monthCloseSummary(rows, period, person, module);
  const byDate = (a: DashRow, b: DashRow) => a.deadline.localeCompare(b.deadline);
  const byLate = (a: DashRow, b: DashRow) => b.daysLate - a.daysLate || byDate(a, b);

  const pdf = await PDFDocument.create();
  pdf.setTitle(clean(`Cierre de mes - ${monthName} - ${scopeName}`));
  pdf.setAuthor("Talentoría");
  pdf.setCreator("CRM Talentoría");
  pdf.setLanguage("es-MX");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  let logo: PDFImage | null = null;
  if (input.logo) {
    try {
      logo = await pdf.embedPng(input.logo);
    } catch {
      logo = null;
    }
  }

  let page: PDFPage = pdf.addPage(PAGE);
  let y = PAGE[1] - M;
  const strip = () => {
    page.drawRectangle({ x: 0, y: PAGE[1] - 6, width: PAGE[0] / 2, height: 6, color: CYAN });
    page.drawRectangle({ x: PAGE[0] / 2, y: PAGE[1] - 6, width: PAGE[0] / 2, height: 6, color: MAGENTA });
  };
  const ensure = (h: number) => {
    if (y - h < BOTTOM) {
      page = pdf.addPage(PAGE);
      strip();
      y = PAGE[1] - M;
    }
  };
  const text = (str: string, x: number, yy: number, size: number, f: PDFFont = font, color: RGB = BODY) => {
    const c = clean(str);
    if (c) page.drawText(c, { x, y: yy, size, font: f, color });
  };
  const textRight = (str: string, xr: number, yy: number, size: number, f: PDFFont = font, color: RGB = BODY) => {
    const c = clean(str);
    if (c) page.drawText(c, { x: xr - f.widthOfTextAtSize(c, size), y: yy, size, font: f, color });
  };
  const hline = (x1: number, x2: number, yy: number, color: RGB = RULE, thickness = 0.6) =>
    page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness, color });
  const swatch = (x: number, yy: number, o: DashOutcome, size = 6) =>
    page.drawRectangle({ x, y: yy, width: size, height: size, color: OC(o) });
  const paragraph = (str: string, size: number, f: PDFFont = font, color: RGB = BODY, x = M, width = W) => {
    for (const l of wrap(str, f, size, width)) {
      ensure(size + 3);
      text(l, x, y, size, f, color);
      y -= size + 2.5;
    }
  };
  const section = (title: string, subtitle?: string, keep = 60) => {
    ensure(keep + 34);
    y -= 10;
    text(title, M, y, 12, bold, NAVY);
    y -= 5;
    hline(M, M + W, y, NAVY, 0.8);
    y -= 12;
    if (subtitle) {
      paragraph(subtitle, 7.5, font, MUTED);
      y -= 3;
    }
  };

  // ---------- Encabezado ----------
  strip();
  if (logo) {
    const h = 30;
    const w = (h * logo.width) / logo.height;
    page.drawImage(logo, { x: PAGE[0] - M - w, y: y - h + 8, width: w, height: h });
  }
  y -= 12;
  text(`Cierre de ${periodLabel(period)}`, M, y, 20, bold, NAVY);
  y -= 18;
  text(`Qué proyectos se terminaron a tiempo y cuáles no · ${scopeName} · ${moduleName}`, M, y, 10, bold, INK);
  y -= 14;
  text(
    `${period === current ? "El mes sigue en curso: las cifras todavía pueden cambiar" : "Mes cerrado"} · Generado el ${formatDate(today)}`,
    M,
    y,
    8.5,
    font,
    MUTED
  );
  y -= 20;

  // ---------- Cifras ----------
  {
    const tiles: { label: string; value: string; note: string; o?: DashOutcome }[] = [
      {
        label: "Cumplimiento a tiempo",
        value: s.pct === null ? "-" : `${s.pct}%`,
        note: `${s.counts.a_tiempo} de ${s.counts.a_tiempo + s.counts.tarde + s.counts.vencida} evaluados`,
      },
      { label: "Terminados a tiempo", value: String(s.counts.a_tiempo), note: "En su fecha o antes", o: "a_tiempo" },
      { label: "Terminados con retraso", value: String(s.counts.tarde), note: "Después de su fecha", o: "tarde" },
      { label: "Sin terminar", value: String(s.counts.vencida), note: "Pasó su fecha y siguen abiertos", o: "vencida" },
    ];
    if (s.counts.por_vencer > 0) tiles.push({ label: "Aún en plazo", value: String(s.counts.por_vencer), note: "Todavía no llega su fecha", o: "por_vencer" });
    const gap = 8;
    const tw = (W - gap * (tiles.length - 1)) / tiles.length;
    const th = 64;
    const top = y;
    tiles.forEach((t, i) => {
      const x = M + i * (tw + gap);
      page.drawRectangle({ x, y: top - th, width: tw, height: th, color: WHITE, borderColor: RULE, borderWidth: 0.8 });
      let lx = x + 8;
      if (t.o) {
        swatch(lx, top - 15.5, t.o, 6.5);
        lx += 9;
      }
      text(fit(t.label, bold, 7.5, x + tw - lx - 6), lx, top - 15, 7.5, bold, MUTED);
      text(t.value, x + 8, top - 40, 20, bold, NAVY);
      text(fit(t.note, font, 7, tw - 14), x + 8, top - 54, 7, font, MUTED);
    });
    y = top - th - 16;
  }

  // ---------- Tablas ----------
  const COLS: { o: DashOutcome; label: string }[] = [
    { o: "a_tiempo", label: "A tiempo" },
    { o: "tarde", label: "Con retraso" },
    { o: "vencida", label: "Sin terminar" },
  ];
  const table = (head: string, items: { label: string; list: DashRow[] }[]) => {
    const colW = 70;
    const pctX = M + W;
    const firstX = pctX - 64 - colW * COLS.length;
    const row = (label: string, list: DashRow[], strong: boolean) => {
      ensure(14);
      const c = countRows(list);
      const p = pctOf(c);
      text(fit(label, strong ? bold : font, 8.5, firstX - M - 8), M + 2, y, 8.5, strong ? bold : font, INK);
      COLS.forEach((col, i) => textRight(String(c[col.o]), firstX + colW * (i + 1) - 8, y, 8.5, strong ? bold : font, BODY));
      textRight(p === null ? "-" : `${p}%`, pctX, y, 8.5, bold, NAVY);
      y -= 4.5;
      hline(M, M + W, y);
      y -= 9.5;
    };
    ensure(40);
    text(head, M + 2, y, 7.5, bold, MUTED);
    COLS.forEach((col, i) => {
      const xr = firstX + colW * (i + 1) - 8;
      swatch(xr - bold.widthOfTextAtSize(col.label, 7.5) - 9, y - 0.5, col.o, 6);
      textRight(col.label, xr, y, 7.5, bold, MUTED);
    });
    textRight("Cumplimiento", pctX, y, 7.5, bold, MUTED);
    y -= 5;
    hline(M, M + W, y, NAVY, 0.6);
    y -= 10;
    const shown = items.filter((i) => i.list.some((r) => r.outcome !== "por_vencer"));
    if (shown.length === 0) {
      text("Sin proyectos evaluados en el mes.", M + 2, y, 8, italic, MUTED);
      y -= 14;
      return;
    }
    for (const i of shown) row(i.label, i.list, false);
    if (shown.length > 1) row("Total", s.list, true);
    y -= 6;
  };

  const modules = [...new Set(s.list.map((r) => r.module || "Otros"))].sort((a, b) => a.localeCompare(b, "es"));
  section("Por división", "Cumplimiento = terminados a tiempo ÷ (a tiempo + con retraso + sin terminar).");
  table("División", modules.map((m) => ({ label: m, list: s.list.filter((r) => (r.module || "Otros") === m) })));
  if (!person) {
    section("Por persona", "Según quien lleva el proyecto, en orden alfabético.");
    table("Persona", people.map((p) => ({ label: p, list: s.list.filter((r) => r.person === p) })));
  }

  // ---------- Listas ----------
  const item = (r: DashRow, showTasks: boolean) => {
    const inner = W - 12;
    const status =
      r.outcome === "a_tiempo"
        ? `Terminado el ${formatDate(r.closedAt)}`
        : r.outcome === "tarde"
          ? `Terminó ${days(r.daysLate)} tarde (${formatDate(r.closedAt)})`
          : r.outcome === "vencida"
            ? `${days(r.daysLate)} de atraso`
            : `Cierra el ${formatDate(r.deadline)}`;
    const statusW = font.widthOfTextAtSize(clean(status), 7.5);
    const titleLines = wrap(r.title, bold, 8.5, inner - statusW - 12);
    const meta = [r.module, r.client, person ? "" : r.person, `fecha estimada de cierre: ${formatDate(r.deadline)}`, r.open ? r.phase : ""]
      .filter(Boolean)
      .join(" · ");
    const metaLines = wrap(meta, font, 7.5, inner);
    // Sin terminar: lo que sigue abierto; con retraso: lo que se cerró tarde
    const relevant = showTasks
      ? (projectTasks[r.key] ?? []).filter((t) => (r.outcome === "vencida" ? t.open : !t.open && t.late))
      : [];
    const tasks = relevant.slice(0, 8);
    const extra = Math.max(0, relevant.length - 8);
    const context = (r.context ?? "").trim();
    const by = r.contextBy ? ` (${r.contextBy}${r.contextAt ? `, ${formatDate(mexicoDate(r.contextAt))}` : ""})` : "";
    const commentLines = context ? wrap(`Comentario del responsable: ${context}${by}`, italic, 7.5, inner) : [];
    const h = titleLines.length * 10.5 + metaLines.length * 9 + tasks.length * 9 + (tasks.length ? 9 : 0) + commentLines.length * 9 + 8;
    ensure(Math.min(h, 120));
    swatch(M, y - 0.5, r.outcome, 6);
    textRight(status, M + W, y, 7.5, r.outcome === "a_tiempo" ? font : bold, r.outcome === "a_tiempo" ? MUTED : LATE_TEXT);
    for (const l of titleLines) {
      text(l, M + 12, y, 8.5, bold, INK);
      y -= 10.5;
    }
    for (const l of metaLines) {
      ensure(9);
      text(l, M + 12, y, 7.5, font, MUTED);
      y -= 9;
    }
    if (tasks.length) {
      ensure(9);
      text(r.outcome === "tarde" ? "Tareas que se cerraron tarde:" : "Tareas atrasadas y pendientes:", M + 12, y, 7.5, bold, BODY);
      y -= 9;
      for (const t of tasks) {
        ensure(9);
        const when = t.open
          ? t.late
            ? `vencía el ${formatDate(t.deadline)}, ${days(t.daysLate)}`
            : t.deadline
              ? `vence el ${formatDate(t.deadline)}`
              : "sin fecha"
          : `vencía el ${formatDate(t.deadline)}, se cerró el ${formatDate(t.closedAt)}`;
        const line = `• ${taskTitle(t, r.title)} (${t.person}) · ${when}${t.waitingFor ? ` · depende de: ${t.waitingFor}` : ""}`;
        text(fit(line, font, 7.5, inner - 8), M + 20, y, 7.5, font, t.late ? LATE_TEXT : BODY);
        y -= 9;
      }
      if (extra > 0) {
        ensure(9);
        text(`y ${extra} más (ver en el CRM)`, M + 20, y, 7.5, italic, MUTED);
        y -= 9;
      }
    }
    for (const l of commentLines) {
      ensure(9);
      text(l, M + 12, y, 7.5, italic, BODY);
      y -= 9;
    }
    y -= 6;
  };
  const group = (title: string, subtitle: string, list: DashRow[], showTasks: boolean, empty: string) => {
    section(`${title} (${list.length})`, subtitle, 40);
    if (list.length === 0) {
      text(empty, M, y, 8.5, italic, MUTED);
      y -= 14;
      return;
    }
    for (const r of list) item(r, showTasks);
  };

  group(
    "Sin terminar",
    "Pasó su fecha estimada de cierre y siguen abiertos. Con las tareas que los están atrasando.",
    [...s.unfinished].sort(byLate),
    true,
    "Ningún proyecto del mes quedó sin terminar."
  );
  group(
    "Terminados con retraso",
    "Se terminaron después de su fecha estimada de cierre. Con las tareas que se cerraron tarde.",
    [...s.late].sort(byLate),
    true,
    "Ningún proyecto del mes se terminó con retraso."
  );
  group(
    "Terminados a tiempo",
    "Se terminaron en su fecha estimada de cierre o antes. Ya están en seguimiento.",
    [...s.onTime].sort(byDate),
    false,
    "Ningún proyecto del mes se terminó a tiempo."
  );
  if (s.pending.length) {
    group("Aún en plazo", "Su fecha de cierre todavía no llega.", [...s.pending].sort(byDate), false, "");
  }

  // ---------- Nota ----------
  section("Cómo se lee", undefined, 30);
  paragraph(
    `Cada proyecto pertenece al mes de su fecha estimada de cierre (capacitación y team building: 2 días hábiles después de la última sesión; consultoría y reclutamiento: la fecha capturada; psicometría: 5 días hábiles después del inicio). No entran cancelados, pausados, propuestas ni lo que debía cerrarse antes del ${formatDate(PROJECTS_START)}. Las tareas salen de la bitácora de tareas del CRM.`,
    7.5,
    font,
    MUTED
  );

  const pages = pdf.getPages();
  const footer = clean(`CRM Talentoría · Cierre de ${periodLabel(period)} · ${scopeName}${module ? ` · ${module}` : ""}`);
  pages.forEach((p, i) => {
    p.drawText(fit(footer, font, 7, W - 70), { x: M, y: 22, size: 7, font, color: FAINT });
    const right = `Página ${i + 1} de ${pages.length}`;
    p.drawText(right, { x: M + W - font.widthOfTextAtSize(right, 7), y: 22, size: 7, font, color: FAINT });
  });
  return pdf.save();
}
