import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const isAccount = path.startsWith("/racun");
  const isAdmin = path === "/admin" || path.startsWith("/admin/");

  // Canonical admin root for PWA start_url / scope.
  if (path === "/admin") {
    const url = request.nextUrl.clone();
    url.pathname = "/admin/";
    return NextResponse.redirect(url);
  }

  if ((isAccount || isAdmin) && !user) {
    const redirect = new URL("/prijava", request.url);
    const nextPath =
      path === "/admin" || path === "/admin/" ? "/admin/" : path;
    redirect.searchParams.set("next", nextPath);
    return NextResponse.redirect(redirect);
  }

  return response;
}

export const config = {
  matcher: ["/racun/:path*", "/admin", "/admin/:path*"],
};
