import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { PASSWORD_RESET_PATH } from "@/lib/auth/app-origin";
import { fillProfileFromOAuthMetadata } from "@/lib/auth/profile-from-oauth";
import { safeAuthNextPath } from "@/lib/auth/safe-next";
import { getSiteUrl } from "@/lib/site";

function redirectOrigin(request: NextRequest): string {
  const requestUrl = request.nextUrl;
  const site = getSiteUrl();
  try {
    const siteOrigin = new URL(site).origin;
    const siteHost = new URL(site).hostname;
    if (
      siteHost &&
      siteHost !== "localhost" &&
      siteHost !== "127.0.0.1" &&
      !/^\d{1,3}(\.\d{1,3}){3}$/.test(siteHost)
    ) {
      return siteOrigin;
    }
  } catch {
    /* fall through */
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  if (forwardedHost && process.env.NODE_ENV === "production") {
    return `${proto}://${forwardedHost}`;
  }
  return requestUrl.origin;
}

function isPasswordResetDestination(next: string, type: string | null): boolean {
  return type === "recovery" || next === PASSWORD_RESET_PATH;
}

function loginErrorRedirect(
  origin: string,
  next: string,
  code: "cancelled" | "oauth" | "session"
) {
  const url = new URL("/prijava", origin);
  url.searchParams.set("next", next);
  url.searchParams.set("authError", code);
  return NextResponse.redirect(url);
}

function recoveryErrorRedirect(origin: string) {
  const url = new URL(PASSWORD_RESET_PATH, origin);
  url.searchParams.set("authError", "expired");
  return NextResponse.redirect(url);
}

/** Safe server log — never auth codes, tokens, cookies, or full URLs with secrets. */
function logAuthCallbackFailure(
  step: "verifyOtp" | "exchange" | "config",
  err: { message?: string; status?: number; code?: string } | null
) {
  console.error("auth callback", {
    step,
    message: err?.message ?? "unknown",
    status: err?.status ?? null,
    code: err?.code ?? null,
  });
}

/**
 * Build a redirect and a Supabase client that writes session cookies onto
 * that same response (so Set-Cookie survives the 302).
 */
function createCallbackClient(request: NextRequest, response: NextResponse) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = redirectOrigin(request);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const oauthError = searchParams.get("error");
  const next = safeAuthNextPath(
    searchParams.get("next"),
    type === "recovery" ? PASSWORD_RESET_PATH : "/racun"
  );
  const recoveryFlow = isPasswordResetDestination(next, type);

  if (oauthError) {
    if (recoveryFlow) return recoveryErrorRedirect(origin);
    const cancelled =
      oauthError === "access_denied" || oauthError === "user_cancelled";
    return loginErrorRedirect(origin, next, cancelled ? "cancelled" : "oauth");
  }

  if (!code && !(tokenHash && type)) {
    return recoveryFlow
      ? recoveryErrorRedirect(origin)
      : loginErrorRedirect(origin, next, "oauth");
  }

  // Placeholder success URL; cookies are attached to this response object.
  const successResponse = NextResponse.redirect(new URL(next, origin));
  const supabase = createCallbackClient(request, successResponse);
  if (!supabase) {
    logAuthCallbackFailure("config", { message: "supabase_unconfigured" });
    return recoveryFlow
      ? recoveryErrorRedirect(origin)
      : loginErrorRedirect(origin, next, "session");
  }

  if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type: type as EmailOtpType,
      token_hash: tokenHash,
    });
    if (error) {
      logAuthCallbackFailure("verifyOtp", error);
      return recoveryFlow
        ? recoveryErrorRedirect(origin)
        : loginErrorRedirect(origin, next, "session");
    }
  } else if (code) {
    // Exchange exactly once on this request. AuthRecoveryBridge only forwards
    // to this route when the code lands elsewhere — it does not exchange.
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      logAuthCallbackFailure("exchange", error);
      return recoveryFlow
        ? recoveryErrorRedirect(origin)
        : loginErrorRedirect(origin, next, "session");
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && !recoveryFlow) {
    await fillProfileFromOAuthMetadata(supabase, user);
  }

  // Cart stays in localStorage; CartProvider merges into DB cart after auth.
  // Checkout draft remains in sessionStorage. No open redirect: `next` validated.
  // successResponse retains all Set-Cookie headers from exchangeCodeForSession.
  return successResponse;
}
