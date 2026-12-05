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

  if ((isAccount || isAdmin) && !user) {
    const redirect = new URL("/prijava", request.url);
    redirect.searchParams.set(
      "next",
      path === "/admin" || path === "/admin/" ? "/admin" : path
    );
    return NextResponse.redirect(redirect);
  }

  return response;
}

export const config = {
  matcher: ["/racun/:path*", "/admin", "/admin/:path*"],
};
