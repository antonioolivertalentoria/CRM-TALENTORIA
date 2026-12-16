import Link from "next/link";
import { ProjectDates } from "@/components/ProjectDates";
import { trainingProject } from "@/lib/projects";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { updateTrainingField } from "@/lib/actions";
import {
  TRAINING_STATUSES,
  PRIORITIES,
  CHECK_STATUSES,
  CHECKLIST_FIELDS,
  quoteFolder,
} from "@/lib/constants";
import { StatusSelect } from "@/components/StatusSelect";
import { EditableField } from "@/components/EditableField";
import { LinkChip } from "@/components/LinkChip";
import { SessionsTable } from "@/components/SessionsTable";
import { MaterialsSection } from "@/components/MaterialsSection";
import { DeleteTrainingButton } from "@/components/DeleteTrainingButton";
import { LogisticsMessage } from "@/components/LogisticsMessage";
import { ConfirmationMessage } from "@/components/ConfirmationMessage";
import { FollowUpMessage } from "@/components/FollowUpMessage";
import { FollowUpComposer } from "@/components/FollowUpComposer";
import { ENCUESTA_CLIENTE, ENCUESTA_CLIENTE_TB } from "@/lib/templates";
import { followUpContext, followUpStage } from "@/lib/follow-up";
import { todayISO } from "@/lib/format";
import { OwnerSelect } from "@/components/OwnerSelect";
import { fetchFacilitators, facilitatorSuggestions } from "@/lib/facilitators";
import { RequestsSection } from "@/components/RequestsSection";
import { TrainingAttachments, type TrainingOrder } from "@/components/TrainingAttachments";
import { taskResults } from "@/lib/task-files";
import { QuoteFiles } from "@/components/QuoteFiles";
import { SurveyReports } from "@/components/SurveyReports";
import type { Client, CustomTask, TaskAttachment, Training, Session, Material, MaterialComment, Profile, TrainingAttachment, TrainingRequest } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TrainingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from("trainings")
    .select("*, clients(*), sessions(*), materials(*)")
    .eq("id", id)
    .single();

  if (!data) notFound();

  const training = data as unknown as Training & {
    clients: Client;
    sessions: Session[];
    materials: Material[];
  };
  const sessions = [...training.sessions].sort(
    (a, b) => a.session_number - b.session_number
  );
  const materials = [...training.materials].sort((a, b) =>
    a.created_at < b.created_at ? -1 : 1
  );

  const isTeamBuilding = training.kind === "Team building";

  const [
    { data: profilesData },
    { data: commentsData },
    catalog,
    { data: requestsData },
    { data: filesData },
    { data: linkedData },
  ] = await Promise.all([
    supabase.from("profiles").select("id, full_name, email").order("full_name"),
    materials.length > 0
      ? supabase
          .from("material_comments")
          .select("*")
          .in("material_id", materials.map((m) => m.id))
          .order("created_at")
      : Promise.resolve({ data: [] }),
    fetchFacilitators(supabase),
    // Las peticiones solo aplican a team buildings; se piden aparte para
    // tolerar que la migración 011 no haya corrido (el error solo deja data en null).
    isTeamBuilding
      ? supabase.from("training_requests").select("*").eq("training_id", id).order("position")
      : Promise.resolve({ data: [] }),
    // Archivos subidos directo a la ficha (la cotización va aparte, arriba).
    supabase.from("training_attachments").select("*").eq("training_id", id).order("created_at"),
    // Tareas ligadas (migración 032): tolerante a que aún no haya corrido
    supabase.from("custom_tasks").select("*").eq("training_id", id).order("created_at"),
  ]);

  // Lo pedido con tareas (constancias, DC-3, gafetes…) y lo que ya se entregó
  const linkedTasks = (linkedData ?? []) as unknown as CustomTask[];
  const { data: linkedFilesData } =
    linkedTasks.length > 0
      ? await supabase
          .from("task_attachments")
          .select("*")
          .in("task_id", linkedTasks.map((t) => t.id))
          .order("created_at")
      : { data: [] };
  const linkedFiles = (linkedFilesData ?? []) as unknown as TaskAttachment[];
  const orders: TrainingOrder[] = linkedTasks.map((t) => ({
    id: t.id,
    title: t.title,
    assignee: t.assignee,
    requested_by: t.requested_by,
    due_date: t.due_date,
    completed_at: t.completed_at,
    done: t.status === "Completada",
    files: taskResults(t, linkedFiles.filter((f) => f.task_id === t.id)),
  }));
  const requests = (requestsData ?? []) as unknown as TrainingRequest[];
  const tbFiles = (filesData ?? []) as unknown as TrainingAttachment[];
  const quoteFiles = tbFiles.filter((f) => f.storage_path.startsWith(quoteFolder(id)));
  const looseFiles = tbFiles.filter((f) => isTeamBuilding || !quoteFiles.includes(f));
  const profiles = (profilesData ?? []) as unknown as Profile[];
  const people = profiles.map((p) => p.full_name);
  const comments = (commentsData ?? []) as unknown as MaterialComment[];

  // Si el cliente es subcliente, mostramos también al cliente "paraguas"
  let parentClient: Pick<Client, "id" | "company"> | null = null;
  if (training.clients.parent_id) {
    const { data: parentData } = await supabase
      .from("clients")
      .select("id, company")
      .eq("id", training.clients.parent_id)
      .maybeSingle();
    parentClient = (parentData as Pick<Client, "id" | "company"> | null) ?? null;
  }

  const save = (field: string) => updateTrainingField.bind(null, training.id, field);
  const today = todayISO();
  const followUp = followUpContext(training);
  const done = sessions.filter((s) => s.status === "Impartida").length;
  const total = training.total_sessions ?? sessions.length;

  const active = sessions.filter((s) => s.status !== "Cancelada");
  const uniqueModalities = [...new Set(active.map((s) => s.modality).filter(Boolean))];
  const trainingModality =
    uniqueModalities.length === 0 ? "" : uniqueModalities.length === 1 ? uniqueModalities[0] : "Mixta";
  const totalHours = active.reduce((acc, s) => acc + (Number(s.duration_hours) || 0), 0);
  const facilitators = [...new Set(active.map((s) => s.facilitator).filter(Boolean))];

  return (
    <div className="space-y-6">
      <nav className="flex items-center justify-between text-sm text-slate-400">
        <span>
          <Link href="/" className="hover:text-brand-cyan-dark hover:underline">Tablero</Link>{" "}
          /{" "}
          {parentClient && (
            <>
              <Link href={`/clientes/${parentClient.id}`} className="hover:text-brand-cyan-dark hover:underline">
                {parentClient.company}
              </Link>{" "}
              /{" "}
            </>
          )}
          <Link href={`/clientes/${training.clients.id}`} className="hover:text-brand-cyan-dark hover:underline">
            {training.clients.company}
          </Link>{" "}
          / <span className="text-slate-600">{training.short_name}</span>
          {isTeamBuilding && (
            <span className="ml-2 rounded-full bg-brand-magenta/10 px-2 py-0.5 text-[11px] font-semibold text-brand-magenta">
              Team building
            </span>
          )}
          {parentClient && (
            <span className="ml-2 rounded-full bg-brand-cyan/10 px-2 py-0.5 text-[11px] font-semibold text-brand-cyan-dark">
              vía {parentClient.company}
            </span>
          )}
        </span>
        <span className="text-xs text-slate-400" title="Los campos se guardan al salir de ellos o al elegir una opción; se iluminan en verde al guardar.">
          ✓ Todo se guarda automáticamente
        </span>
      </nav>

      {/* Encabezado */}
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-64 flex-1">
            <EditableField
              value={training.short_name}
              onSave={save("short_name")}
              className="!text-2xl font-bold !text-brand-navy"
            />
            <div className="mt-1 flex items-center gap-2 px-2 text-xs text-slate-400">
              <span>Nombre oficial:</span>
              <EditableField
                value={training.official_name}
                onSave={save("official_name")}
                placeholder="Como irá en constancias"
                className="!text-xs"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <StatusSelect
              value={training.status}
              options={TRAINING_STATUSES}
              onChange={save("status")}
            />
            <StatusSelect
              value={training.priority}
              options={PRIORITIES}
              onChange={save("priority")}
            />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="h-2 w-48 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand-cyan to-brand-magenta"
              style={{ width: total ? `${(done / total) * 100}%` : "0%" }}
            />
          </div>
          <span className="text-sm font-medium text-slate-500">
            {done} de {total || "?"} sesiones impartidas
          </span>
          <span className="text-sm text-slate-400">
            {trainingModality && <>· <span className="font-medium text-slate-600">{trainingModality}</span></>}
            {totalHours > 0 && <> · <span className="font-medium text-slate-600">{totalHours} h totales</span></>}
            {facilitators.length > 0 && <> · Facilita: <span className="font-medium text-slate-600">{facilitators.join(", ")}</span></>}
          </span>
        </div>

        {/* Links siempre a la mano */}
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-4">
          {!isTeamBuilding && (
            <LogisticsMessage
              trainingId={training.id}
              modalities={sessions.map((s) => s.modality)}
              whatsapp={training.clients.whatsapp}
              status={training.mensaje_logistica}
              courseNames={[training.short_name ?? "", training.official_name ?? ""]}
              usaIa={training.usa_ia ?? ""}
              herramientasIa={training.herramientas_ia ?? ""}
              requiereComputadora={training.requiere_computadora ?? ""}
            />
          )}
          {!isTeamBuilding && (
            <ConfirmationMessage
              trainingId={training.id}
              data={{
                clientContact: training.client_contact ?? "",
                officialName: training.official_name ?? "",
                shortName: training.short_name ?? "",
                sessions,
                venue: training.venue ?? "",
                logisticsInfo: training.logistics_info ?? "",
              }}
              whatsapp={training.clients.whatsapp}
              status={training.mensaje_confirmacion ?? "Pendiente"}
            />
          )}
          <LinkChip label="Carpeta Drive" url={training.drive_folder_url} onSave={save("drive_folder_url")} />
          {!isTeamBuilding && (
            <>
              <LinkChip label="Temario" url={training.temario_url} onSave={save("temario_url")} />
              <LinkChip label="Lista de participantes" url={training.participants_url} onSave={save("participants_url")} />
              <QuoteFiles trainingId={training.id} files={quoteFiles} />
            </>
          )}
          <LinkChip label="Grupo WhatsApp" url={training.whatsapp_group} onSave={save("whatsapp_group")} />
        </div>
      </header>

      <ProjectDates
        project={trainingProject(training as unknown as Record<string, unknown> & { sessions: Session[]; clients: Client })}
        hint={
          isTeamBuilding
            ? "El cierre estimado se calcula solo: 2 días hábiles después de la última sesión. Se cierra al enviar la encuesta al cliente."
            : "El cierre estimado se calcula solo: 2 días hábiles después de la última sesión. Se cierra al enviar los entregables (manual, constancias, insignias, DC-3, encuesta e informe) y de ahí pasa a seguimiento."
        }
      />

      {/* Información general */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
          Información general
        </h2>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-xs font-semibold text-slate-400" title="Lleva la logística: mensajes, listas, envíos, encuestas y seguimientos. El contenido lo hace quien aparece en cada material.">
              Responsable de logística
            </p>
            <OwnerSelect value={training.internal_owner} people={people} onChange={save("internal_owner")} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400" title="Quien vendió el proyecto. Logística le avisa del cierre en #comercial-capacitación en cuanto terminan las sesiones.">
              Comercial
            </p>
            <OwnerSelect value={training.comercial} people={people} onChange={save("comercial")} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Total de sesiones</p>
            <EditableField value={training.total_sessions?.toString() ?? ""} type="number" onSave={save("total_sessions")} />
          </div>
          {!isTeamBuilding && (
            <div>
              <p className="text-xs font-semibold text-slate-400">Fecha límite de materiales</p>
              <EditableField value={training.materials_deadline ?? ""} type="date" onSave={save("materials_deadline")} />
            </div>
          )}
          {!isTeamBuilding && (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs font-semibold text-slate-400" title="Dirección, sala o área y referencia para llegar. Alimenta el mensaje de confirmación.">
                Sede / dirección
              </p>
              <EditableField
                value={training.venue ?? ""}
                onSave={save("venue")}
                multiline
                rows={3}
                placeholder={"Dirección completa (calle y número, colonia, ciudad)\nSala o área\nReferencia para llegar"}
              />
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-slate-400">Contacto del cliente</p>
            <EditableField value={training.client_contact} onSave={save("client_contact")} placeholder="Nombre del contacto" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400">Correo del contacto</p>
            <EditableField value={training.client_email} onSave={save("client_email")} placeholder="correo@empresa.com" />
          </div>
        </div>
      </section>

      {!isTeamBuilding && (
        <>
        {/* Respuestas logísticas del cliente */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Información logística confirmada
          </h2>
          <p className="mb-3 mt-0.5 text-xs text-slate-400">
            Pega aquí las respuestas del cliente al mensaje de logística (vestimenta, accesos,
            sala, participantes, estacionamiento…). Se respetan los saltos de línea y viñetas.
          </p>
          <EditableField
            value={training.logistics_info}
            onSave={save("logistics_info")}
            multiline
            rows={10}
            placeholder={"Ejemplo:\n• Vestimenta: casual, sin calzado de seguridad.\n• Acceso: registro en recepción con INE.\n• Sala: disponible 30 min antes, acomodo en herradura.\n• WiFi y proyector confirmados…"}
          />
        </section>

        <MaterialsSection
          trainingId={training.id}
          materials={materials}
          comments={comments}
          people={people}
        />
        </>
      )}

      {isTeamBuilding && (
        <RequestsSection trainingId={training.id} requests={requests} people={people} />
      )}

      <SessionsTable
        trainingId={training.id}
        sessions={sessions}
        people={people}
        facilitators={facilitatorSuggestions(people, catalog)}
      />

      <TrainingAttachments
        trainingId={training.id}
        attachments={looseFiles}
        orders={orders}
        isTeamBuilding={isTeamBuilding}
      />

      {/* Seguimiento del team building: encuesta al cliente contratante */}
      {isTeamBuilding && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            Seguimiento
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Después del evento, manda la encuesta de satisfacción al cliente que contrató (en las 48h siguientes).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <FollowUpMessage
              trainingId={training.id}
              field="encuesta_final"
              label="Encuesta al cliente"
              title="Encuesta de satisfacción del cliente contratante"
              text={ENCUESTA_CLIENTE_TB}
              whatsapp={training.clients.whatsapp}
              status={training.encuesta_final}
            />
          </div>
        </section>
      )}

      {/* Checklist post-capacitación */}
      {!isTeamBuilding && (
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
          Entregas y seguimiento
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Según el proceso Talentoría: entregas en máximo 48h después del curso, cierre administrativo y seguimiento a 20 y 30 días.
        </p>
        {/* Los mensajes de seguimiento (encuesta al cliente y días 20 y 30), listos para copiar o mandar por
            WhatsApp; al marcarlos como enviados se palomea su punto del
            checklist y desaparece la tarea de "Mis tareas". */}
        <div className="mb-4 mt-3 flex flex-wrap items-center gap-2">
          <FollowUpMessage
            trainingId={training.id}
            field="encuesta_final"
            label="Encuesta al cliente"
            title="Encuesta de satisfacción del cliente contratante"
            text={ENCUESTA_CLIENTE}
            whatsapp={training.clients.whatsapp}
            status={training.encuesta_final}
          />
          <FollowUpComposer
            trainingId={training.id}
            context={followUp}
            stage={followUpStage(followUp.statuses, followUp.lastDate, today, "seguimiento_20")}
            today={today}
            label="Mensaje día 20"
          />
          <FollowUpComposer
            trainingId={training.id}
            context={followUp}
            stage={followUpStage(followUp.statuses, followUp.lastDate, today, "seguimiento_30")}
            today={today}
            label="Mensaje día 30"
          />
        </div>
        <div className="mb-4 max-w-2xl text-sm">
          <p className="text-xs font-semibold text-slate-500">
            Lo que se llevaron{" "}
            <span className="font-normal text-slate-400">
              (para el mensaje del día 20: completa «¿ya pusieron en práctica …?»)
            </span>
          </p>
          <EditableField
            value={training.aprendizajes ?? ""}
            onSave={save("aprendizajes")}
            placeholder="Ej. el feedback con el modelo TALENT o las herramientas de liderazgo situacional"
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CHECKLIST_FIELDS.map((f) => (
            <div
              key={f.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2.5"
              title={f.hint}
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-700">{f.label}</p>
                <p className="truncate text-[11px] text-slate-400">{f.hint}</p>
              </div>
              <StatusSelect
                value={(training as unknown as Record<string, string>)[f.key] ?? f.def ?? "Pendiente"}
                options={CHECK_STATUSES}
                onChange={save(f.key)}
                small
              />
            </div>
          ))}
        </div>
      </section>
      )}

      {/* Informes de la encuesta de satisfacción (aplican también a team buildings) */}
      <SurveyReports
        participantsUrl={training.informe_encuesta_url}
        clientUrl={training.informe_encuesta_cliente_url}
        onSaveParticipants={save("informe_encuesta_url")}
        onSaveClient={save("informe_encuesta_cliente_url")}
      />

      {/* Notas */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">
            Acciones específicas / notas
          </h3>
          <EditableField value={training.notes} onSave={save("notes")} multiline placeholder="Notas visibles del proyecto…" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">
            Observaciones internas
          </h3>
          <EditableField value={training.internal_notes} onSave={save("internal_notes")} multiline placeholder="Solo para el equipo…" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-slate-500">
            Dudas por resolver
          </h3>
          <EditableField value={training.questions} onSave={save("questions")} multiline placeholder="¿Qué falta confirmar con el cliente?" />
        </div>
      </section>

      <footer className="flex justify-end border-t border-slate-200 pt-4">
        <DeleteTrainingButton
          trainingId={training.id}
          clientId={training.clients.id}
          name={training.short_name}
        />
      </footer>
    </div>
  );
}
