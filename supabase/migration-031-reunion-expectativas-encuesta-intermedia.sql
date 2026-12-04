-- Migración 031 (04-dic-2026): dos casillas nuevas en capacitaciones,
-- pedidas por Pao el 3-dic-2026.
--
-- 1. reunion_expectativas: según el procedimiento de capacitaciones (Pao y
--    Ari), reunión de expectativas con el cliente máximo 3 semanas antes
--    del curso; si hay menos tiempo, mínimo 24 horas antes.
-- 2. encuesta_intermedia: en programas largos (Diplomado, programa de
--    Liderazgo) la encuesta se manda también a la mitad, por si hay que
--    ajustar algo, además de la del final. Nace en "No aplica": se pone en
--    "Pendiente" en la ficha de los programas que la lleven.
--
-- Se puede correr más de una vez sin daño.

alter table public.trainings
  add column if not exists reunion_expectativas text not null default 'Pendiente',
  add column if not exists encuesta_intermedia text not null default 'No aplica';

-- Lo que ya empezó, ya terminó o es team building no lleva reunión de
-- expectativas pendiente: se deja en "No aplica" para no crear tareas viejas.
update public.trainings t
   set reunion_expectativas = 'No aplica'
 where t.reunion_expectativas = 'Pendiente'
   and (
     t.kind = 'Team building'
     or t.status in ('Finalizada', 'En seguimiento', 'Cancelada')
     or exists (
       select 1 from public.sessions s
        where s.training_id = t.id
          and s.session_date is not null
          and s.session_date <= current_date
          and s.status <> 'Cancelada'
     )
   );
