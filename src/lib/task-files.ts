import type { CustomTask, TaskAttachment } from "@/lib/types";

/** Capacitación o team building que se puede ligar a una tarea propia. */
export type TrainingOption = {
  id: string;
  name: string;
  client_id: string;
  company: string;
};

/** Pedidos que terminan en archivos de la capacitación. */
export const DOCUMENT_REQUEST = /dc\s*-?\s*3|constancia|gafete/i;

/**
 * Archivos que son el resultado de una tarea: sus entregables. Si no hay
 * ninguno marcado así, los que subió quien la hizo (es fácil dejar el
 * resultado como insumo). Nunca los que mandó quien la pidió.
 */
export function taskResults<
  F extends Pick<TaskAttachment, "category" | "uploaded_by">,
>(task: Pick<CustomTask, "assignee" | "requested_by">, files: F[]): F[] {
  const deliverables = files.filter((f) => f.category === "entregable");
  if (deliverables.length > 0) return deliverables;
  if (!task.assignee || task.assignee === task.requested_by) return [];
  return files.filter((f) => f.uploaded_by === task.assignee);
}
