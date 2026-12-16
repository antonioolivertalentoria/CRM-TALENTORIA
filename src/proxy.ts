import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  // Modo demostración: sin Supabase configurado no hay login;
  // se entra directo con datos de ejemplo.
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supaUrl || supaUrl.includes("placeholder")) {
    if (request.nextUrl.pathname.startsWith("/login")) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isLogin = request.nextUrl.pathname.startsWith("/login");
  // Recuperar contraseña: se entra sin sesión (y /auth/confirm es quien la abre)
  const isRecovery =
    request.nextUrl.pathname.startsWith("/recuperar") || request.nextUrl.pathname.startsWith("/auth/confirm");
  if (isRecovery) return response;

  if (!user && !isLogin) {
    const url = request.nextUrl.clone();
    // Las ligas del correo de tareas y las de capacitaciones regresan a su destino después de entrar
    const target = url.pathname + url.search;
    url.pathname = "/login";
    url.search = "";
    if (/^\/(tareas|capacitaciones\/)/.test(target)) url.searchParams.set("next", target);
    return NextResponse.redirect(url);
  }
  // Usuario invitado (migración 022): solo ve Marketing y sus tareas. La
  // base ya le niega lo demás; esto evita que llegue a pantallas vacías.
  const guest = user?.app_metadata?.role === "invitado";
  const path = request.nextUrl.pathname;
  const guestAllowed =
    path.startsWith("/marketing") || path.startsWith("/tareas") || path.startsWith("/cambiar-contrasena");

  if (user && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = guest ? "/marketing" : "/";
    return NextResponse.redirect(url);
  }
  if (user && guest && !guestAllowed) {
    const url = request.nextUrl.clone();
    url.pathname = "/marketing";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
