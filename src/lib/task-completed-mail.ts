import type { TaskAttachment } from "@/lib/types";

const APP_URL = "https://crm-talentoria.vercel.app";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type MailFile = Pick<TaskAttachment, "id" | "file_name" | "category">;

/**
 * Cuerpo del correo "Tarea completada", con la liga de cada entregable. Las
 * ligas pasan por el CRM (/tareas/archivo/<id>): no vencen y piden sesión.
 *
 * "Subir como" arranca en Insumo, así que es fácil que el resultado quede
 * ahí: si la tarea no tiene entregables, se listan todos sus archivos.
 */
export function taskCompletedHtml(
  task: { id: string; title: string },
  completedBy: string,
  files: MailFile[],
  /** Capacitación o team building de la tarea: ahí quedan guardados los archivos. */
  training: { id: string; short_name: string } | null = null
): string {
  const deliverables = files.filter((f) => f.category === "entregable");
  const listed = deliverables.length > 0 ? deliverables : files;
  const heading = deliverables.length > 0 ? "📤 Entregables" : "📎 Archivos de la tarea";

  const filesHtml =
    listed.length === 0
      ? ""
      : `
        <p style="font-size:13px;font-weight:bold;margin:18px 0 6px">${heading} (${listed.length})</p>
        <ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">
          ${listed
            .map(
              (f) =>
                `<li><a href="${APP_URL}/tareas/archivo/${f.id}" style="color:#0086b8">${esc(f.file_name)}</a></li>`
            )
            .join("")}
        </ul>`;

  const button = training
    ? { href: `${APP_URL}/capacitaciones/${training.id}#archivos`, text: "Ver los archivos en la capacitación" }
    : { href: `${APP_URL}/tareas?completada=${task.id}`, text: "Ver la tarea en el CRM" };

  return `
      <div style="font-family:Arial,sans-serif;color:#16345f">
        <div style="height:6px;background:linear-gradient(90deg,#00aeef,#e6007e);border-radius:3px"></div>
        <h2 style="margin:16px 0 4px">✅ Tarea completada</h2>
        <p style="font-size:15px;margin:8px 0"><strong>${esc(task.title)}</strong></p>
        <p style="color:#64748b;font-size:13px;margin:4px 0">
          La completó: ${esc(completedBy || "alguien del equipo")}
        </p>${
          training
            ? `
        <p style="color:#64748b;font-size:13px;margin:4px 0">Los archivos quedaron guardados en «${esc(training.short_name)}».</p>`
            : ""
        }${filesHtml}
        <p style="margin:18px 0 0">
          <a href="${button.href}" style="display:inline-block;background:#00aeef;background:linear-gradient(90deg,#00aeef,#e6007e);color:#fff;font-weight:bold;font-size:14px;padding:10px 22px;border-radius:8px;text-decoration:none">${button.text}</a>
        </p>
        <p style="color:#94a3b8;font-size:12px;margin-top:16px">
          Recibes este aviso porque al crear la tarea se marcó "avisar al completarla".
          Para abrir los archivos se entra con tu usuario del CRM. — CRM Talentoría
        </p>
      </div>`;
}
