-- ============================================================
-- Migración 032 — Tareas ligadas a su capacitación (15-dic-2026)
-- Ejecutar en: Supabase Dashboard > SQL Editor > New query
-- (una sola vez; es aditiva: no modifica ni borra datos existentes)
--
-- Pao pide constancias, DC-3 y gafetes con una tarea; América sube los
-- archivos ahí y Pao dejaba de verlos. Con esta liga, la ficha de la
-- capacitación (o del team building) muestra el pedido y sus archivos.
--
-- on delete set null: si se borra la capacitación, la tarea se conserva.
-- ============================================================

alter table public.custom_tasks
  add column if not exists training_id uuid references public.trainings (id) on delete set null;

create index if not exists custom_tasks_training_id_idx
  on public.custom_tasks (training_id);

-- Que la API vea la columna nueva de inmediato
notify pgrst, 'reload schema';

-- Los tres pedidos que América ya entregó, ligados a su capacitación
update public.custom_tasks
  set training_id = 'eac73db4-f917-48ea-96f5-77435f76fca4' -- Ensomex: Respeto y Convivencia Laboral
  where id in ('29275a4b-1cff-4938-b8c1-f90f4dd2a3db', 'a4c48d5c-e9a0-480c-89ee-ef37d86b858c')
    and training_id is null;
update public.custom_tasks
  set training_id = 'e047a12a-5c63-4aa3-b519-d6beb298f431' -- Jóvenes Adelante: Feedback efectivo
  where id = '179a6eda-c127-47f0-a6e9-fb27fe57a6e1'
    and training_id is null;
