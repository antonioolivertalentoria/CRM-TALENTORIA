export type Client = {
  id: string;
  parent_id: string | null;
  company: string;
  razon_social: string;
  rfc: string;
  contact_name: string;
  email: string;
  whatsapp: string;
  notes: string;
  /** Zona horaria de la sede, ej. "America/Matamoros" (migración 019; falta si no se ha corrido). */
  timezone?: string;
  created_at: string;
  updated_at: string;
};

export type Training = {
  id: string;
  client_id: string;
  short_name: string;
  official_name: string;
  /** "Capacitación" (por defecto) o "Team building" (migración 011). */
  kind?: string;
  status: string;
  total_sessions: number | null;
  internal_owner: string;
  /** Comercial que vendió el proyecto; recibe los avisos de cierre (migración 018). */
  comercial: string;
  client_contact: string;
  client_email: string;
  whatsapp_group: string;
  temario_url: string;
  drive_folder_url: string;
  participants_url: string;
  /** Informe de resultados de la encuesta de satisfacción de participantes (migración 017). */
  informe_encuesta_url: string;
  /** Informe de la encuesta de satisfacción del cliente contratante (migración 017). */
  informe_encuesta_cliente_url: string;
  materials_deadline: string | null;
  priority: string;
  envio_manual: string;
  envio_constancias: string;
  envio_insignias: string;
  envio_dc3: string;
  envio_leads: string;
  encuesta_participantes: string;
  informe_encuesta: string;
  encuesta_final: string;
  factura: string;
  seguimiento_20: string;
  seguimiento_30: string;
  /** Aviso a Comercial al cerrar el curso: entregables y factura (migración 018). */
  cierre_comercial: string;
  /** Aviso a Comercial al terminar el acompañamiento de 30 días (migración 018). */
  postventa_comercial: string;
  mensaje_logistica: string;
  logistics_info: string;
  /** Sede: dirección, sala o área y referencia (migración 020; falta si no se ha corrido). */
  venue?: string;
  /** Mensaje de confirmación al cliente (migración 020; falta si no se ha corrido). */
  mensaje_confirmacion?: string;
  /** ¿El curso usa IA? '' sin definir | 'Sí' | 'No' (migración 026; falta si no se ha corrido). */
  usa_ia?: string;
  /** Herramientas de IA que usarán los participantes (migración 026). */
  herramientas_ia?: string;
  /** Presencial: cada participante lleva computadora. '' | 'Sí' | 'No' (migración 026). */
  requiere_computadora?: string;
  /** Lo que se llevaron: completa «¿ya pusieron en práctica …?» del seguimiento (migración 027). */
  aprendizajes?: string;
  /** Reunión de expectativas con el cliente (migración 031; falta si no se ha corrido). */
  reunion_expectativas?: string;
  /** Encuesta a la mitad del programa; nace en 'No aplica' (migración 031). */
  encuesta_intermedia?: string;
  contenido_facilitador: string;
  lista_participantes: string;
  impresion_manuales: string;
  encuestas_qr: string;
  liga_sesion_valida: string;
  notes: string;
  internal_notes: string;
  questions: string;
  /** Día en que se cerró el proyecto: entregables enviados (migración 030). */
  closed_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type Session = {
  id: string;
  training_id: string;
  session_number: number;
  module: string;
  status: string;
  session_date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Zona de la hora capturada, la de la sede (migración 019; falta si no se ha corrido). */
  timezone?: string;
  duration_hours: number | null;
  facilitator: string;
  modality: string;
  platform: string;
  session_link: string;
  enrolled: number | null;
  attended: number | null;
  survey_status: string;
  survey_url: string;
  survey_results_status: string;
  survey_results_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type Material = {
  id: string;
  training_id: string;
  type: string;
  name: string;
  url: string;
  status: string;
  maker: string;
  reviewer: string;
  due_date: string | null;
  review_requested_at: string | null;
  created_at: string;
};

export type MaterialComment = {
  id: string;
  material_id: string;
  author: string;
  body: string;
  created_at: string;
};

export type ReminderPrefs = {
  enabled: boolean;
  kinds: string[];
};

export type Profile = {
  id: string;
  full_name: string;
  email: string;
  reminder_prefs?: ReminderPrefs;
};

export type CustomTask = {
  id: string;
  title: string;
  details: string;
  assignee: string;
  requested_by: string;
  client_id: string | null;
  /** Capacitación o team building al que pertenece (migración 032). */
  training_id?: string | null;
  due_date: string | null;
  status: string;
  completed_at: string | null;
  /** Al completarse, avisar por correo a quien la pidió (migración 009). */
  notify_on_complete?: boolean;
  created_at: string;
  updated_at: string;
};

export type TaskAttachment = {
  id: string;
  task_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  /** "insumo" (material para trabajar) o "entregable" (resultado). */
  category?: string;
  created_at: string;
};

export type Facilitator = {
  id: string;
  name: string;
  is_internal: boolean;
  active: boolean;
  /** Para invitarlo a los eventos de calendario (migración 012). */
  email?: string;
  created_at: string;
};

export type TimeEntry = {
  id: string;
  task_key: string;
  task_title: string;
  person: string;
  minutes: number;
  entry_date: string;
  created_at: string;
};

export type Subtask = {
  id: string;
  task_id: string;
  title: string;
  due_date: string | null;
  done: boolean;
  position: number;
  created_at: string;
};

/** Avance de una tarea que ya se empezó pero no se puede cerrar (migración 016). */
export type TaskProgress = {
  task_key: string;
  task_title: string;
  /** "En proceso" | "En espera" */
  status: string;
  /** Solo en "En espera": de qué o de quién depende. */
  waiting_for: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
};

/** Una anotación de la bitácora: "esto fue lo que hice" (migración 016). */
export type TaskProgressNote = {
  id: string;
  task_key: string;
  note: string;
  author: string;
  created_at: string;
};

export type TrainingRequest = {
  id: string;
  training_id: string;
  title: string;
  assignee: string;
  requested_by: string;
  due_date: string | null;
  done: boolean;
  position: number;
  created_at: string;
};

/**
 * Pedido de constancias, DC-3 o gafetes (migración 029): quien lleva el
 * proyecto lo pide, América lo hace y se lo entrega.
 */
export type DocumentOrder = {
  id: string;
  training_id: string;
  doc_type: string;
  /** Pedida → Realizada → Entregada */
  status: string;
  quantity: number | null;
  details: string;
  maker: string;
  requested_by: string;
  needed_by: string | null;
  files_url: string;
  corrections: number;
  correction_note: string;
  requested_at: string;
  made_at: string | null;
  delivered_at: string | null;
  created_at: string;
};

export type TrainingAttachment = {
  id: string;
  training_id: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  created_at: string;
};

export type ActivityEvent = {
  id: string;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  created_at: string;
};

export type TrainingWithClient = Training & { clients: Pick<Client, "id" | "company"> };
export type TrainingWithSessions = TrainingWithClient & { sessions: Session[] };

// ---------------- Consultoría (migración 013) ----------------

export type ConsultingProject = {
  id: string;
  client_id: string;
  name: string;
  status: string;
  priority: string;
  leader: string;
  team: string;
  comercial: string;
  internal_owner: string;
  authorized_at: string | null;
  /** Fecha de inicio y fecha estimada de cierre, capturadas desde el alta (migración 030). */
  start_date?: string | null;
  estimated_close?: string | null;
  /** Día en que se enviaron los entregables finales (migración 030). */
  closed_at?: string | null;
  alcance: string;
  entregables: string;
  contracted_hours: number | null;
  whatsapp_group: string;
  drive_folder_url: string;
  /** Carpeta de Drive con los documentos y formatos de siempre (migración 017). */
  documents_url: string;
  /** Informe de la encuesta de satisfacción de participantes (migración 017). */
  informe_encuesta_url: string;
  /** Informe de la encuesta de satisfacción del cliente contratante (migración 017). */
  informe_encuesta_cliente_url: string;
  kickoff_date: string | null;
  kickoff_start: string | null;
  kickoff_end: string | null;
  delivery_date: string | null;
  delivery_start: string | null;
  delivery_end: string | null;
  expediente_completo: string;
  grupo_wa: string;
  ficha_interna: string;
  minuta_arranque: string;
  plan_trabajo: string;
  plan_validado: string;
  entregables_enviados: string;
  aceptacion_cliente: string;
  factura: string;
  encuesta: string;
  cierre_interno: string;
  seguimiento_20: string;
  /** Aviso a Comercial al entregar el proyecto: entregables y factura (migración 018). */
  cierre_comercial: string;
  /** Aviso a Comercial al terminar el seguimiento posproyecto de 20 días (migración 018). */
  postventa_comercial: string;
  notes: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
};

export type ConsultingMilestone = {
  id: string;
  project_id: string;
  title: string;
  responsible: string;
  due_date: string | null;
  est_hours: number | null;
  status: string;
  review_requested_at: string | null;
  position: number;
  created_at: string;
};

/**
 * Sesión de un proyecto de consultoría (migración 017). Las reuniones de
 * arranque y entrega siguen en el proyecto porque de ellas cuelgan los
 * plazos del mapa; estas son todas las demás, sin límite de cuántas.
 */
export type ConsultingSession = {
  id: string;
  project_id: string;
  title: string;
  session_date: string | null;
  start_time: string | null;
  end_time: string | null;
  /** Zona de la hora capturada, la de la sede (migración 019; falta si no se ha corrido). */
  timezone?: string;
  modality: string;
  platform: string;
  session_link: string;
  facilitator: string;
  status: string;
  notes: string;
  position: number;
  created_at: string;
  updated_at: string;
};

export type ConsultingInput = {
  id: string;
  project_id: string;
  title: string;
  due_date: string | null;
  received: boolean;
  received_at: string | null;
  created_at: string;
};

export type ConsultingChange = {
  id: string;
  project_id: string;
  title: string;
  in_scope: boolean;
  status: string;
  amount: number | null;
  notes: string;
  created_at: string;
};

export type ConsultingAttachment = {
  id: string;
  project_id: string;
  /** Si el archivo cuelga de un hito (entregable) o insumo (migración 014). */
  milestone_id?: string | null;
  input_id?: string | null;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  category: string;
  created_at: string;
};

// ---------------- Reclutamiento (migración 015) ----------------

export type RecruitmentVacancy = {
  id: string;
  client_id: string;
  position: string;
  status: string;
  priority: string;
  recruiter: string;
  comercial: string;
  internal_owner: string;
  openings: number;
  salary: string;
  location: string;
  modality: string;
  perfil: string;
  publication_media: string;
  budget: number | null;
  vacancy_url: string;
  whatsapp_group: string;
  drive_folder_url: string;
  /** Informe de la encuesta de satisfacción de candidatos (migración 017). */
  informe_encuesta_url: string;
  /** Informe de la encuesta de satisfacción del cliente contratante (migración 017). */
  informe_encuesta_cliente_url: string;
  quote_authorized_at: string | null;
  /** Paso 4 del flujo: desde aquí corren TODOS los plazos. */
  requisition_at: string | null;
  profile_meeting_date: string | null;
  profile_authorized_at: string | null;
  published_at: string | null;
  candidates_sent_at: string | null;
  hire_date: string | null;
  /** Fecha estimada de cierre, la captura el reclutador (migración 030). */
  estimated_close?: string | null;
  /** Día en que se confirmó el ingreso: ahí se cierra el reclutamiento (migración 030). */
  closed_at?: string | null;
  guarantee_days: number;
  /** Fase en la que iba cuando se pausó (migración 023). */
  paused_from?: string | null;
  /** Día en que se pausó (migración 023). */
  paused_at?: string | null;
  /** Días que estuvo en pausa con la terna corriendo: recorren su plazo (migración 023). */
  paused_days?: number;
  levantamiento_autorizado: string;
  continua_persona: string;
  factura_anticipo: string;
  requisicion_enviada: string;
  contacto_cliente: string;
  levantamiento_perfil: string;
  levantamiento_enviado: string;
  estrategia_publicacion: string;
  dashboard_actualizado: string;
  filtrado_entrevistas: string;
  factura_cobertura: string;
  factura_enviada: string;
  factura_confirmada: string;
  ingreso_confirmado: string;
  aviso_candidatos: string;
  seguimiento_cliente: string;
  correo_garantia: string;
  notes: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
};

export type RecruitmentCandidate = {
  id: string;
  vacancy_id: string;
  name: string;
  phone: string;
  email: string;
  source: string;
  cv_url: string;
  status: string;
  interviewed_at: string | null;
  sent_at: string | null;
  client_interview_at: string | null;
  psychometrics: string;
  psychometrics_at: string | null;
  references_status: string;
  notes: string;
  position: number;
  created_at: string;
};

export type RecruitmentAttachment = {
  id: string;
  vacancy_id: string;
  candidate_id?: string | null;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  uploaded_by: string;
  category: string;
  created_at: string;
};

// ---------------- Marketing (migración 021) ----------------

export type MarketingProject = {
  id: string;
  /** "Mailing" | "SEO" */
  kind: string;
  name: string;
  status: string;
  /** Oliver: responsable general / calidad y transferencia. */
  owner: string;
  /** Perla: dirección y aprobación. */
  director: string;
  /** Óscar en el documento: "Colaborador responsable" (usuario invitado). */
  collaborator: string;
  /** Eduardo: compra de dominios (SEO paso 6). */
  finance: string;
  /** Lo que vencía antes de esta fecha se hizo fuera del CRM. */
  started_at: string;
  /** Primer mes del ciclo mensual (día 1). */
  start_month: string;
  end_month: string | null;
  priorities: string;
  drive_folder_url: string;
  dashboard_url: string;
  slack_channel_url: string;
  notes: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
};

/** Lo capturado de un paso del flujo (los pasos viven en marketing-flows.ts). */
export type MarketingStep = {
  id: string;
  project_id: string;
  step_key: string;
  status: string;
  result: string;
  due_date: string | null;
  evidence_url: string;
  notes: string;
  blocker: string;
  blocker_at: string | null;
  completed_at: string | null;
  rounds: number;
  updated_by: string;
  created_at: string;
  updated_at: string;
};

export type MarketingPeriod = {
  id: string;
  project_id: string;
  period: string;
  bonus_criteria: string;
  notes: string;
};

export type MarketingSend = {
  id: string;
  project_id: string;
  period: string;
  send_date: string | null;
  send_time: string | null;
  /** Correo | Masterclass | Recurso */
  type: string;
  base: string;
  subject: string;
  objective: string;
  cta: string;
  resource: string;
  content_url: string;
  status: string;
  evidence_url: string;
  incidents: string;
  base_size: number | null;
  delivered: number | null;
  bounces: number | null;
  unsubscribes: number | null;
  clicks: number | null;
  signups: number | null;
  replies: number | null;
  leads: number | null;
  scheduled_at: string | null;
  sent_at: string | null;
  notes: string;
  position: number;
  created_at: string;
  updated_at: string;
};

export type MarketingLead = {
  id: string;
  project_id: string | null;
  channel: string;
  lead_date: string;
  name: string;
  email: string;
  company: string;
  job_title: string;
  source: string;
  segment: string;
  consent: string;
  /** Suscripción | Oportunidad comercial */
  lead_type: string;
  commercial_action: string;
  responsible: string;
  next_step: string;
  duplicate: boolean;
  sent_to_commercial: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type MarketingPage = {
  id: string;
  project_id: string;
  name: string;
  service: string;
  city: string;
  url: string;
  reference_url: string;
  audience: string;
  offer: string;
  objective: string;
  cta: string;
  main_query: string;
  architecture: string;
  domain: string;
  target_date: string | null;
  status: string;
  data_url: string;
  lead_origin: string;
  notes: string;
  position: number;
  created_at: string;
  updated_at: string;
};

export type MarketingUrl = {
  id: string;
  project_id: string;
  url: string;
  service: string;
  city: string;
  purpose: string;
  indexing: string;
  form: string;
  responsible: string;
  last_updated: string | null;
  improvement: string;
  notes: string;
  created_at: string;
};

// ---------------- Psicometría (migración 028) ----------------

export type PsychometricRequest = {
  id: string;
  client_id: string;
  title: string;
  /** Requisición | En aplicación | Reportes | Entregada (solas) | Pausada | Cancelada */
  status: string;
  /** Empresa | Guardería */
  report_type: string;
  /** PSICOMETRÍA en el mapa: dueña del proceso. */
  evaluator: string;
  comercial: string;
  tests: string;
  /** Ligas y tiempos que van en el mensaje a la persona (paso 6). */
  test_links: string;
  /** Paso 1: desde aquí corren los plazos. */
  requisition_at: string | null;
  client_deadline: string | null;
  requisicion_revisada: string;
  /** Rombo 3: Pendiente | Sí | No */
  info_completa: string;
  info_checked_at: string | null;
  whatsapp_group: string;
  drive_folder_url: string;
  notes: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
};

export type PsychometricPerson = {
  id: string;
  request_id: string;
  name: string;
  phone: string;
  email: string;
  job_title: string;
  /** Activa | Cancelada */
  status: string;
  sent_at: string | null;
  /** Rombo 8: Pendiente | Recibidas | No recibidas */
  receipt: string;
  receipt_at: string | null;
  client_followup: string;
  tests_done: string;
  tests_done_at: string | null;
  report_status: string;
  report_done_at: string | null;
  report_url: string;
  /** Rombo 12: Pendiente | Apta | Apta con reservas | No apta */
  result: string;
  result_at: string | null;
  validation: string;
  validated_at: string | null;
  delivered_at: string | null;
  notes: string;
  position: number;
  created_at: string;
};
