import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const path = request.nextUrl.pathname;

  // Filter/sort query URLs on the collection — interactive UX only.
  // Canonical brand landings live at /znamka/[slug].
  if (path === "/kolekcija" && request.nextUrl.searchParams.size > 0) {
    response.headers.set("X-Robots-Tag", "noindex, follow");
  }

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
        // Re-apply collection noindex after cookie rewrite.
        if (path === "/kolekcija" && request.nextUrl.searchParams.size > 0) {
          response.headers.set("X-Robots-Tag", "noindex, follow");
        }
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Recovery session must reach the new-password form — never bounce to home/account.
  if (path === "/novo-geslo") {
    return response;
  }

  const isAccount = path.startsWith("/racun");
  const isAdmin = path === "/admin" || path.startsWith("/admin/");

  if ((isAccount || isAdmin) && !user) {
    const redirect = new URL("/prijava", request.url);
    redirect.searchParams.set(
      "next",
      path === "/admin" || path === "/admin/" ? "/admin/" : path
    );
    return NextResponse.redirect(redirect);
  }

  return response;
}

export const config = {
  matcher: [
    "/racun/:path*",
    "/admin",
    "/admin/:path*",
    "/kolekcija",
    "/novo-geslo",
  ],
};
