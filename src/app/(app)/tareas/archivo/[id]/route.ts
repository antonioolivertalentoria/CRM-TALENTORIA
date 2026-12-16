import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ATTACHMENTS_BUCKET } from "@/lib/constants";

export const dynamic = "force-dynamic";

/**
 * Liga fija de un archivo de tarea: /tareas/archivo/<id>. Es la que va en el
 * correo de "Tarea completada" y en las tareas completadas.
 *
 * El archivo es privado y su URL firmada vence en una hora, así que no se
 * puede mandar por correo. Esta liga no vence: revisa la sesión (sin sesión,
 * proxy.ts manda a /login y de ahí regresa aquí) y firma una nueva cada vez.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const { data: taskFile } = await supabase
    .from("task_attachments")
    .select("storage_path, file_name")
    .eq("id", id)
    .maybeSingle();
  // Si la tarea se borró, su entregable pasó a la capacitación con el mismo id
  const { data: file } = taskFile
    ? { data: taskFile }
    : await supabase
        .from("training_attachments")
        .select("storage_path, file_name")
        .eq("id", id)
        .maybeSingle();
  if (!file) return notAvailable("Este archivo ya no está en el CRM: lo eliminaron, o se eliminó su tarea.", 404);

  const { data, error } = await supabase.storage
    .from(ATTACHMENTS_BUCKET)
    .createSignedUrl(file.storage_path, 3600);
  if (error || !data) return notAvailable("No se pudo abrir el archivo. Inténtalo de nuevo en un momento.", 502);

  // El nombre se agrega aquí y no con la opción `download` de supabase-js, que
  // lo codifica dos veces ("participaci%C3%B3n.pdf" en vez de "participación.pdf")
  return NextResponse.redirect(`${data.signedUrl}&download=${encodeURIComponent(file.file_name)}`);
}

function notAvailable(message: string, status: number) {
  return new NextResponse(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Archivo no disponible</title>
<body style="font-family:Arial,sans-serif;color:#16345f;max-width:460px;margin:15vh auto;padding:0 20px;text-align:center">
<h1 style="font-size:20px">Archivo no disponible</h1><p style="color:#64748b">${message}</p>
<p><a href="/tareas" style="color:#0086b8;font-weight:bold">Ir a Mis tareas</a></p></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
