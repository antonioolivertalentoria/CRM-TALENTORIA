"use client";

import type { TrainingOption } from "@/lib/task-files";

/**
 * Selector de la capacitación o team building de una tarea. Con cliente
 * elegido enseña solo los suyos; sin cliente, todos con su nombre.
 */
export function TrainingPicker({
  trainings,
  clientId,
  value,
  onChange,
  className,
}: {
  trainings: TrainingOption[];
  clientId: string;
  value: string;
  onChange: (training: TrainingOption | null) => void;
  className?: string;
}) {
  const options = clientId ? trainings.filter((t) => t.client_id === clientId) : trainings;
  return (
    <select
      name="training_id"
      aria-label="Capacitación o team building"
      value={value}
      onChange={(e) => onChange(trainings.find((t) => t.id === e.target.value) ?? null)}
      className={className}
    >
      <option value="">
        {clientId && options.length === 0
          ? "Este cliente no tiene capacitaciones"
          : "No es de una capacitación"}
      </option>
      {options.map((t) => (
        <option key={t.id} value={t.id}>
          {clientId ? t.name : `${t.company} · ${t.name}`}
        </option>
      ))}
    </select>
  );
}
