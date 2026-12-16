"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { reopenCustomTaskAction, deleteCustomTaskAction } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import type { CustomTask, TaskAttachment } from "@/lib/types";
import { fileIcon, formatSize } from "./TaskAttachments";

type TaskWithClient = CustomTask & { clients?: { id: string; company: string } | null };

/** Archivos de una tarea ya completada: solo para abrirlos, sin editar. */
function FileGroup({ label, files }: { label: string; files: TaskAttachment[] }) {
  if (files.length === 0) return null;
  return (
    <div className="mt-2">
      <p className="mb-1 text-[11px] font-semibold text-slate-500">
        {label} ({files.length})
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {files.map((f) => (
          <li key={f.id} className="max-w-full">
            <a
              href={`/tareas/archivo/${f.id}`}
              target="_blank"
              rel="noopener noreferrer"
              title={`Abrir ${f.file_name}`}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs hover:border-brand-cyan"
            >
              <span className="shrink-0">{fileIcon(f.mime_type, f.file_name)}</span>
              <span className="min-w-0 wrap-anywhere font-medium text-brand-cyan-dark">{f.file_name}</span>
              <span className="shrink-0 text-[11px] text-slate-400">{formatSize(f.file_size)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Historial de tareas propias completadas, con sus archivos a la vista para
 * que quien pidió la tarea los revise sin reabrirla. Se pueden reabrir
 * (vuelven a la lista de pendientes) o eliminar definitivamente.
 */
export function CompletedCustomTasks({
  tasks,
  attachmentsByTask = {},
  focusId = "",
}: {
  tasks: TaskWithClient[];
  attachmentsByTask?: Record<string, TaskAttachment[]>;
  /** Tarea a la que llega la liga del correo: abre el historial y la resalta. */
  focusId?: string;
}) {
  const [open, setOpen] = useState(() => tasks.some((t) => t.id === focusId));
  const [pending, startTransition] = useTransition();
  const focusRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: "center" });
  }, []);

  if (tasks.length === 0) return null;

  return (
    <section>
      <button
        onClick={() => setOpen((v) => !v)}
        className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-slate-500 hover:text-brand-cyan-dark"
      >
        <span className={`transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
        Tareas propias completadas
        <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-500">
          {tasks.length}
        </span>
      </button>

      {open && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <ul className="divide-y divide-slate-100">
            {tasks.map((t) => {
              const files = attachmentsByTask[t.id] ?? [];
              const focused = t.id === focusId;
              return (
                <li
                  key={t.id}
                  ref={focused ? focusRef : undefined}
                  className={`flex flex-wrap items-start gap-3 px-4 py-2.5 ${
                    focused ? "bg-brand-cyan/10" : "hover:bg-slate-50/70"
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 border-emerald-500 bg-emerald-500 text-white">
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                    </svg>
                  </span>
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-medium text-slate-600 line-through">{t.title}</p>
                    <p className="text-xs text-slate-400">
                      {t.clients?.company ?? "Marca blanca / interno"}
                      {t.assignee ? ` · ${t.assignee}` : ""}
                      {t.requested_by && t.requested_by !== t.assignee ? ` · La pidió ${t.requested_by}` : ""}
                      {t.completed_at ? ` · Completada el ${formatDate(t.completed_at.slice(0, 10))}` : ""}
                    </p>
                    {t.training_id && (
                      <Link
                        href={`/capacitaciones/${t.training_id}#archivos`}
                        className="text-xs font-semibold text-brand-cyan-dark hover:underline"
                      >
                        📁 Ver los archivos en la capacitación
                      </Link>
                    )}
                    <FileGroup label="📤 Entregables" files={files.filter((f) => f.category === "entregable")} />
                    <FileGroup label="📥 Insumos" files={files.filter((f) => f.category !== "entregable")} />
                  </div>
                  <button
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        await reopenCustomTaskAction(t.id);
                      })
                    }
                    className="shrink-0 rounded-full border border-brand-cyan/40 bg-brand-cyan/10 px-3 py-1 text-xs font-semibold text-brand-cyan-dark transition hover:bg-brand-cyan/20 disabled:opacity-60"
                  >
                    ↺ Reabrir
                  </button>
                  <button
                    title="Eliminar definitivamente"
                    disabled={pending}
                    onClick={() => {
                      if (confirm(`¿Eliminar definitivamente "${t.title}"?`)) {
                        startTransition(async () => {
                          const res = await deleteCustomTaskAction(t.id);
                          if (res?.error) alert(res.error);
                        });
                      }
                    }}
                    className="shrink-0 text-slate-300 transition hover:text-red-500"
                  >
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
