/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Cliente Supabase simulado para el modo demostración.
 * Implementa el subconjunto de la API que usa esta app
 * (select/insert/update/delete con eq/not/order/limit/single)
 * sobre los datos en memoria de store.ts.
 */
import { getDemoStore, type DemoStore } from "./store";

export function isDemoMode(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return !url || url.includes("placeholder");
}

type Row = Record<string, any>;

const DEFAULTS: Record<string, Row> = {
  clients: { company: "", razon_social: "", rfc: "", contact_name: "", email: "", whatsapp: "", notes: "" },
  trainings: {
    official_name: "",
    status: "Propuesta",
    total_sessions: null,
    internal_owner: "",
    client_contact: "",
    client_email: "",
    whatsapp_group: "",
    temario_url: "",
    drive_folder_url: "",
    participants_url: "",
    materials_deadline: null,
    priority: "Media",
    envio_manual: "Pendiente",
    envio_constancias: "Pendiente",
    envio_insignias: "Pendiente",
    envio_dc3: "Pendiente",
    envio_leads: "Pendiente",
    encuesta_participantes: "Pendiente",
    encuesta_final: "Pendiente",
    factura: "Pendiente",
    seguimiento_20: "Pendiente",
    seguimiento_30: "Pendiente",
    mensaje_logistica: "Pendiente",
    logistics_info: "",
    venue: "",
    mensaje_confirmacion: "Pendiente",
    contenido_facilitador: "Pendiente",
    lista_participantes: "Pendiente",
    impresion_manuales: "Pendiente",
    encuestas_qr: "Pendiente",
    liga_sesion_valida: "Pendiente",
    reunion_expectativas: "Pendiente",
    encuesta_intermedia: "No aplica",
    notes: "",
    internal_notes: "",
    questions: "",
  },
  sessions: {
    session_number: 1,
    module: "",
    status: "Programada",
    session_date: null,
    start_time: null,
    end_time: null,
    duration_hours: null,
    facilitator: "",
    modality: "",
    platform: "",
    session_link: "",
    enrolled: null,
    attended: null,
    survey_status: "Pendiente",
    survey_url: "",
    survey_results_status: "Pendiente",
    survey_results_url: "",
    notes: "",
  },
  materials: { type: "Otro", name: "", url: "", status: "Pendiente", maker: "", reviewer: "", due_date: null, review_requested_at: null },
  material_comments: { author: "", body: "" },
  profiles: { full_name: "", email: "" },
  custom_tasks: {
    title: "",
    details: "",
    assignee: "",
    requested_by: "",
    client_id: null,
    training_id: null,
    due_date: null,
    status: "Pendiente",
    completed_at: null,
  },
  // Pedidos de constancias, DC-3 y gafetes (migración 029)
  document_orders: {
    status: "Pedida",
    quantity: null,
    details: "",
    maker: "",
    requested_by: "",
    needed_by: null,
    files_url: "",
    corrections: 0,
    correction_note: "",
    requested_at: new Date().toISOString(),
    made_at: null,
    delivered_at: null,
  },
  // Marketing (migración 021): lo que la base pondría por defecto
  marketing_projects: {
    status: "Activo",
    finance: "Eduardo Évora",
    end_month: null,
    priorities: "",
    drive_folder_url: "",
    dashboard_url: "",
    slack_channel_url: "",
    notes: "",
    internal_notes: "",
  },
  marketing_steps: {
    status: "Pendiente",
    result: "",
    due_date: null,
    evidence_url: "",
    notes: "",
    blocker: "",
    blocker_at: null,
    completed_at: null,
    rounds: 0,
    updated_by: "",
  },
  marketing_periods: { bonus_criteria: "", notes: "" },
  marketing_sends: {
    send_date: null,
    send_time: null,
    type: "Correo",
    base: "",
    subject: "",
    objective: "",
    cta: "",
    resource: "",
    content_url: "",
    status: "En preparación",
    evidence_url: "",
    incidents: "",
    base_size: null,
    delivered: null,
    bounces: null,
    unsubscribes: null,
    clicks: null,
    signups: null,
    replies: null,
    leads: null,
    scheduled_at: null,
    sent_at: null,
    notes: "",
    position: 0,
  },
  marketing_leads: {
    project_id: null,
    channel: "Mailing",
    name: "",
    email: "",
    company: "",
    job_title: "",
    source: "",
    segment: "",
    consent: "Sí",
    lead_type: "Suscripción",
    commercial_action: "",
    responsible: "",
    next_step: "",
    duplicate: false,
    sent_to_commercial: null,
    notes: "",
  },
  marketing_pages: {
    service: "",
    city: "CDMX",
    url: "",
    reference_url: "",
    audience: "",
    offer: "",
    objective: "",
    cta: "",
    main_query: "",
    architecture: "Por decidir",
    domain: "",
    target_date: null,
    status: "En curso",
    data_url: "",
    lead_origin: "Pendiente",
    notes: "",
    position: 0,
  },
  marketing_urls: {
    service: "",
    city: "",
    purpose: "",
    indexing: "Por revisar",
    form: "",
    responsible: "",
    last_updated: null,
    improvement: "",
    notes: "",
  },
  psychometric_requests: {
    status: "Requisición",
    report_type: "Empresa",
    evaluator: "Jacqueline Lara",
    comercial: "Perla Torres",
    tests: "",
    test_links: "",
    requisition_at: null,
    client_deadline: null,
    requisicion_revisada: "Pendiente",
    info_completa: "Pendiente",
    info_checked_at: null,
    whatsapp_group: "",
    drive_folder_url: "",
    notes: "",
    internal_notes: "",
  },
  psychometric_people: {
    phone: "",
    email: "",
    job_title: "",
    status: "Activa",
    sent_at: null,
    receipt: "Pendiente",
    receipt_at: null,
    client_followup: "Pendiente",
    tests_done: "Pendiente",
    tests_done_at: null,
    report_status: "Pendiente",
    report_done_at: null,
    report_url: "",
    result: "Pendiente",
    result_at: null,
    validation: "Pendiente",
    validated_at: null,
    delivered_at: null,
    notes: "",
    position: 0,
  },
};

function compare(a: any, b: any): number {
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function resolveSelect(store: DemoStore, table: string, row: Row, sel: string): Row {
  const out: Row = { ...row };
  if (table === "trainings") {
    if (sel.includes("clients(")) {
      out.clients = store.clients.find((c) => c.id === row.client_id) ?? null;
    }
    if (sel.includes("sessions(")) {
      out.sessions = store.sessions.filter((s) => s.training_id === row.id);
    }
    if (sel.includes("materials(")) {
      out.materials = store.materials.filter((m) => m.training_id === row.id);
    }
  }
  if (table === "clients" && sel.includes("trainings(")) {
    out.trainings = store.trainings.filter((t) => t.client_id === row.id);
  }
  if (table === "sessions" && sel.includes("trainings(")) {
    const t = store.trainings.find((t) => t.id === row.training_id);
    out.trainings = t
      ? sel.includes("clients(")
        ? { ...t, clients: store.clients.find((c) => c.id === t.client_id) ?? null }
        : { ...t }
      : null;
  }
  // Consultoría y reclutamiento: el proyecto/vacante trae su cliente y la
  // sesión trae su proyecto
  if (
    (table === "consulting_projects" || table === "recruitment_vacancies" || table === "psychometric_requests") &&
    sel.includes("clients(")
  ) {
    out.clients = store.clients.find((c) => c.id === row.client_id) ?? null;
  }
  if (table === "consulting_sessions" && sel.includes("consulting_projects(")) {
    const p = ((store as any).consulting_projects ?? []).find((p: Row) => p.id === row.project_id);
    out.consulting_projects = p
      ? { ...p, clients: store.clients.find((c) => c.id === p.client_id) ?? null }
      : null;
  }
  return out;
}

function cascadeDelete(store: DemoStore, table: string, ids: Set<string>) {
  if (table === "clients") {
    const trainingIds = new Set(
      store.trainings.filter((t) => ids.has(t.client_id)).map((t) => t.id)
    );
    store.trainings = store.trainings.filter((t) => !ids.has(t.client_id));
    store.sessions = store.sessions.filter((s) => !trainingIds.has(s.training_id));
    store.materials = store.materials.filter((m) => !trainingIds.has(m.training_id));
  }
  if (table === "trainings") {
    store.sessions = store.sessions.filter((s) => !ids.has(s.training_id));
    store.materials = store.materials.filter((m) => !ids.has(m.training_id));
  }
}

class DemoQuery implements PromiseLike<{ data: any; error: any }> {
  private filters: ((r: Row) => boolean)[] = [];
  private orders: { field: string; asc: boolean }[] = [];
  private limitN?: number;
  private offsetN = 0;
  private mode: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private conflictField = "id";
  private wantSingle = false;
  private maybe = false;
  private payload?: Row | Row[];
  private selectStr = "*";

  constructor(private table: keyof DemoStore) {}

  select(sel = "*") {
    this.selectStr = sel;
    return this;
  }
  eq(field: string, value: any) {
    this.filters.push((r) => String(r[field]) === String(value));
    return this;
  }
  not(field: string, op: string, value: any) {
    if (op === "is" && value === null) {
      this.filters.push((r) => r[field] !== null && r[field] !== undefined);
    }
    return this;
  }
  gte(field: string, value: any) {
    this.filters.push((r) => r[field] !== null && r[field] !== undefined && String(r[field]) >= String(value));
    return this;
  }
  lt(field: string, value: any) {
    this.filters.push((r) => r[field] !== null && r[field] !== undefined && String(r[field]) < String(value));
    return this;
  }
  lte(field: string, value: any) {
    this.filters.push((r) => r[field] !== null && r[field] !== undefined && String(r[field]) <= String(value));
    return this;
  }
  like(field: string, pattern: string) {
    const re = new RegExp(
      "^" + pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*").replace(/_/g, ".") + "$"
    );
    this.filters.push((r) => re.test(String(r[field] ?? "")));
    return this;
  }
  in(field: string, values: any[]) {
    const set = new Set(values.map(String));
    this.filters.push((r) => set.has(String(r[field])));
    return this;
  }
  order(field: string, opts?: { ascending?: boolean }) {
    this.orders.push({ field, asc: opts?.ascending !== false });
    return this;
  }
  limit(n: number) {
    this.limitN = n;
    return this;
  }
  range(from: number, to: number) {
    this.offsetN = from;
    this.limitN = to - from + 1;
    return this;
  }
  single() {
    this.wantSingle = true;
    return this;
  }
  maybeSingle() {
    this.wantSingle = true;
    this.maybe = true;
    return this;
  }
  insert(payload: Row | Row[]) {
    this.mode = "insert";
    this.payload = payload;
    return this;
  }
  upsert(payload: Row, opts?: { onConflict?: string }) {
    this.mode = "upsert";
    this.payload = payload;
    this.conflictField = opts?.onConflict ?? "id";
    return this;
  }
  update(payload: Row) {
    this.mode = "update";
    this.payload = payload;
    return this;
  }
  delete() {
    this.mode = "delete";
    return this;
  }

  then<T1 = any, T2 = never>(
    onfulfilled?: ((value: { data: any; error: any }) => T1 | PromiseLike<T1>) | null,
    onrejected?: ((reason: any) => T2 | PromiseLike<T2>) | null
  ) {
    return Promise.resolve(this.exec()).then(onfulfilled, onrejected);
  }

  private exec(): { data: any; error: any } {
    const store = getDemoStore();
    // Tablas que el store de ejemplo no trae (adjuntos, tiempo, subtareas,
    // avance de tareas, consultoría, reclutamiento…) arrancan vacías en vez
    // de tronar: así el modo demo sigue sirviendo aunque se agreguen módulos.
    if (!(store as any)[this.table]) (store as any)[this.table] = [];
    const rows: Row[] = store[this.table] as Row[];
    const now = new Date().toISOString();

    if (this.mode === "insert") {
      const items = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
      const inserted = items.map((item) => ({
        id: crypto.randomUUID(),
        ...(DEFAULTS[this.table] ?? {}),
        ...item,
        created_at: now,
        updated_at: now,
      }));
      rows.push(...inserted);
      return this.finish(store, inserted);
    }

    if (this.mode === "upsert") {
      const items = (Array.isArray(this.payload) ? this.payload : [this.payload]) as Row[];
      const saved = items.map((item) => {
        // onConflict puede ser compuesto: "project_id,step_key"
        const fields = this.conflictField.split(",").map((f) => f.trim());
        const existing = rows.find((r) =>
          fields.every((f) => String(r[f]) === String(item[f]))
        );
        if (existing) {
          Object.assign(existing, item, { updated_at: now });
          return existing;
        }
        const created = {
          id: crypto.randomUUID(),
          ...(DEFAULTS[this.table] ?? {}),
          ...item,
          created_at: now,
          updated_at: now,
        };
        rows.push(created);
        return created;
      });
      return this.finish(store, saved);
    }

    if (this.mode === "update") {
      const matched = rows.filter((r) => this.filters.every((f) => f(r)));
      for (const r of matched) Object.assign(r, this.payload, { updated_at: now });
      return this.finish(store, matched);
    }

    if (this.mode === "delete") {
      const matched = rows.filter((r) => this.filters.every((f) => f(r)));
      const ids = new Set(matched.map((r) => r.id as string));
      (store as any)[this.table] = rows.filter((r) => !ids.has(r.id));
      cascadeDelete(store, this.table, ids);
      return { data: matched, error: null };
    }

    let result = rows.filter((r) => this.filters.every((f) => f(r)));
    for (const o of [...this.orders].reverse()) {
      result = [...result].sort(
        (a, b) => compare(a[o.field], b[o.field]) * (o.asc ? 1 : -1)
      );
    }
    if (this.limitN !== undefined) result = result.slice(this.offsetN, this.offsetN + this.limitN);
    return this.finish(store, result);
  }

  private finish(store: DemoStore, result: Row[]): { data: any; error: any } {
    const mapped = result.map((r) => resolveSelect(store, this.table, r, this.selectStr));
    if (this.wantSingle) {
      const first = mapped[0] ?? null;
      if (!first && !this.maybe) {
        return { data: null, error: { message: "No rows found (demo)" } };
      }
      return { data: first, error: null };
    }
    return { data: mapped, error: null };
  }
}

export function createDemoClient() {
  return {
    auth: {
      async getUser() {
        return {
          data: { user: { id: "demo-user", email: "demo@talentoria.com" } },
          error: null,
        };
      },
      async signInWithPassword() {
        return { data: {}, error: null };
      },
      async signOut() {
        return { error: null };
      },
    },
    storage: {
      from() {
        return {
          async remove() {
            return { data: [], error: null };
          },
          async createSignedUrl() {
            return { data: null, error: { message: "En el modo demostración no se descargan archivos." } };
          },
        };
      },
    },
    from(table: string) {
      return new DemoQuery(table as keyof DemoStore);
    },
  };
}
