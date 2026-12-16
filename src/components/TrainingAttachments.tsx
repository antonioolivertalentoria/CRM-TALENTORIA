"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  registerTrainingAttachmentAction,
  deleteTrainingAttachmentAction,
  getTrainingAttachmentUrlAction,
} from "@/lib/actions";
import { ATTACHMENTS_BUCKET, MAX_ATTACHMENT_MB } from "@/lib/constants";
import { formatSize } from "./TaskAttachments";
import { formatDate } from "@/lib/format";
import type { TaskAttachment, TrainingAttachment } from "@/lib/types";

/** Tarea ligada a la capacitación, con los archivos que ya se entregaron en ella. */
export type TrainingOrder = {
  id: string;
  title: string;
  assignee: string;
  requested_by: string;
  due_date: string | null;
  completed_at: string | null;
  done: boolean;
  files: TaskAttachment[];
};

export function safeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .slice(-80);
}

export function fileIcon(mime: string, name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (mime.startsWith("image/")) return "🖼️";
  if (mime === "application/pdf" || ext === "pdf") return "📕";
  if (["doc", "docx"].includes(ext)) return "📘";
  if (["xls", "xlsx", "csv"].includes(ext)) return "📗";
  if (["ppt", "pptx"].includes(ext)) return "📙";
  if (["zip", "rar", "7z"].includes(ext)) return "🗜️";
  return "📎";
}

/**
 * Archivos de la capacitación o del team building. Junta dos cosas:
 * - Lo que se pidió con una tarea (constancias, DC-3, gafetes…) y lo que ya
 *   se entregó en ella. Aquí solo se abre; se corrige desde la tarea.
 * - Los archivos que se suben directo a la ficha: van del navegador al bucket
 *   privado y se bajan con URL firmada temporal.
 */
export function TrainingAttachments({
  trainingId,
  attachments,
  orders,
  isTeamBuilding,
}: {
  trainingId: string;
  attachments: TrainingAttachment[];
  orders: TrainingOrder[];
  isTeamBuilding: boolean;
}) {
  const [items, setItems] = useState<TrainingAttachment[]>(attachments);
  const [uploading, setUploading] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const upload = async (files: FileList | File[]) => {
    setError("");
    const list = Array.from(files);
    const tooBig = list.filter((f) => f.size > MAX_ATTACHMENT_MB * 1024 * 1024);
    if (tooBig.length > 0) {
      setError(
        `Estos archivos pasan de ${MAX_ATTACHMENT_MB} MB y no se subieron: ${tooBig.map((f) => f.name).join(", ")}. Para archivos pesados, usa Drive y pega la liga en las notas.`
      );
    }
    const ok = list.filter((f) => f.size <= MAX_ATTACHMENT_MB * 1024 * 1024);
    if (ok.length === 0) return;

    setUploading(ok.map((f) => f.name));
    const supabase = createClient();

    for (const file of ok) {
      const folder = isTeamBuilding
        ? `teambuildings/${trainingId}`
        : `capacitaciones/${trainingId}/archivos`;
      const path = `${folder}/${crypto.randomUUID()}-${safeName(file.name)}`;
      const { error: upErr } = await supabase.storage
        .from(ATTACHMENTS_BUCKET)
        .upload(path, file, { contentType: file.type || "application/octet-stream" });

      if (upErr) {
        setError(`No se pudo subir ${file.name}: ${upErr.message}`);
        continue;
      }

      const res = await registerTrainingAttachmentAction({
        trainingId,
        storagePath: path,
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type || "",
      });

      if ("error" in res) {
        setError(`Se subió ${file.name} pero no se pudo registrar: ${res.error}`);
        continue;
      }

      setItems((prev) => [...prev, res.attachment]);
    }

    setUploading([]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const open = (att: TrainingAttachment) => {
    startTransition(async () => {
      const res = await getTrainingAttachmentUrlAction(att.id);
      if ("error" in res) setError(res.error);
      else window.open(res.url, "_blank", "noopener,noreferrer");
    });
  };

  const remove = (att: TrainingAttachment) => {
    if (!confirm(`¿Eliminar el archivo "${att.file_name}"?`)) return;
    startTransition(async () => {
      const res = await deleteTrainingAttachmentAction(att.id);
      if (res?.error) {
        setError(res.error);
        return;
      }
      setItems((prev) => prev.filter((x) => x.id !== att.id));
    });
  };

  const total = items.length + orders.reduce((n, o) => n + o.files.length, 0);

  return (
    <section id="archivos" className="scroll-ml-72 scroll-mt-20 rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          {isTeamBuilding ? "Archivos del team building" : "Archivos de la capacitación"} ({total})
        </h2>
        <Link
          href={`/tareas?capacitacion=${trainingId}`}
          className="rounded-lg bg-brand-cyan px-3 py-1.5 text-xs font-semibold text-white shadow transition hover:bg-brand-cyan-dark"
        >
          + Pedir constancias, DC-3 o gafetes
        </Link>
      </div>
      <div className="p-4">
        <p className="mb-3 text-xs text-slate-400">
          Aquí quedan guardadas las constancias, los DC-3, los gafetes y los demás archivos que se
          entregan en las tareas de {isTeamBuilding ? "este team building" : "esta capacitación"}. Haz clic
          en un archivo para descargarlo.
        </p>

        {orders.length > 0 && (
          <ul className="mb-4 space-y-2">
            {orders.map((o) => (
              <li key={o.id} className="rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="text-sm font-medium text-slate-700">{o.title}</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      o.done ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {o.done ? "Terminada" : o.files.length > 0 ? "Con archivos, sin terminar" : "Pendiente"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {o.assignee ? `La hace ${o.assignee}` : "Sin asignar"}
                  {o.requested_by && o.requested_by !== o.assignee ? ` · La pidió ${o.requested_by}` : ""}
                  {o.done && o.completed_at
                    ? ` · Terminada el ${formatDate(o.completed_at.slice(0, 10))}`
                    : o.due_date
                      ? ` · Para el ${formatDate(o.due_date)}`
                      : ""}
                </p>
                {o.files.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {o.files.map((f) => (
                      <li key={f.id} className="max-w-full">
                        <a
                          href={`/tareas/archivo/${f.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`Descargar ${f.file_name}`}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs hover:border-brand-cyan"
                        >
                          <span className="shrink-0">{fileIcon(f.mime_type, f.file_name)}</span>
                          <span className="min-w-0 wrap-anywhere font-medium text-brand-cyan-dark">{f.file_name}</span>
                          <span className="shrink-0 text-[11px] text-slate-400">{formatSize(f.file_size)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">
                    {o.done
                      ? "La tarea se terminó sin archivos adjuntos."
                      : "Todavía no hay archivos. Van a aparecer aquí en cuanto se suban en la tarea."}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}

        {items.length > 0 && (
          <ul className="mb-3 grid gap-1.5 sm:grid-cols-2">
            {items.map((att) => (
              <li
                key={att.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
              >
                <span className="shrink-0">{fileIcon(att.mime_type, att.file_name)}</span>
                <button
                  onClick={() => open(att)}
                  disabled={pending}
                  className="min-w-0 flex-1 truncate text-left text-xs font-medium text-brand-cyan-dark hover:underline disabled:opacity-60"
                  title={`Abrir ${att.file_name}`}
                >
                  {att.file_name}
                </button>
                <span className="shrink-0 text-[11px] text-slate-400">{formatSize(att.file_size)}</span>
                {att.uploaded_by && (
                  <span className="hidden shrink-0 text-[11px] text-slate-300 sm:inline" title={`Subió: ${att.uploaded_by}`}>
                    {att.uploaded_by.split(" ")[0]}
                  </span>
                )}
                <button
                  onClick={() => remove(att)}
                  disabled={pending}
                  title="Eliminar archivo"
                  className="shrink-0 text-slate-300 transition hover:text-red-500"
                >
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}

        {uploading.length > 0 && (
          <p className="mb-2 text-xs text-slate-400">Subiendo {uploading.join(", ")}…</p>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files.length > 0) upload(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-lg border-2 border-dashed px-3 py-3 text-center text-xs transition ${
            dragging
              ? "border-brand-cyan bg-brand-cyan/10 text-brand-cyan-dark"
              : "border-slate-300 bg-white text-slate-400 hover:border-brand-cyan hover:text-brand-cyan-dark"
          }`}
        >
          📎 Arrastra aquí otros archivos o haz clic para elegirlos
          <span className="block text-[10px] text-slate-400">Hasta {MAX_ATTACHMENT_MB} MB por archivo</span>
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) upload(e.target.files);
          }}
        />

        {error && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-700">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
