import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refresca la sesión en cada request y protege /dashboard. El resto
// de la app (home, futuras páginas públicas) no queda bloqueado por
// defecto — cada ruta protegida se agrega explícitamente acá.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // No ejecutar código entre createServerClient y getClaims(): quitar
  // esta llamada puede desloguear usuarios al azar.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  if (!user && request.nextUrl.pathname.startsWith("/dashboard")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/login";
    return NextResponse.redirect(url);
  }

  // Se recuerda el último negocio visitado para que el login lleve
  // derecho ahí en vez de a /dashboard, que para quien tiene uno solo
  // es un menú de un ítem que hay que atravesar en cada sesión.
  //
  // Va en una cookie y no en la base a propósito: es una preferencia
  // de este dispositivo, no un dato del negocio, y así no cuesta una
  // escritura por navegación.
  const enOrg = request.nextUrl.pathname.match(
    /^\/dashboard\/org\/([0-9a-f-]{36})(\/|$)/i
  );
  if (enOrg) {
    supabaseResponse.cookies.set("ultima_org", enOrg[1], {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 90,
      path: "/",
    });
  }

  // Devolver supabaseResponse tal cual (o copiar sus cookies a
  // cualquier response de reemplazo) o las sesiones se desincronizan.
  return supabaseResponse;
}
