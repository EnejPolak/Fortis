import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { PASSWORD_RESET_PATH } from "@/lib/auth/app-origin";
import { fillProfileFromOAuthMetadata } from "@/lib/auth/profile-from-oauth";
import { safeAuthNextPath } from "@/lib/auth/safe-next";
import { getSiteUrl } from "@/lib/site";
import { createServerSupabase } from "@/lib/supabase/server";

function redirectOrigin(request: Request): string {
  const requestUrl = new URL(request.url);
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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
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

  const supabase = await createServerSupabase();
  if (!supabase) {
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
      console.error("auth callback verifyOtp", error.message);
      return recoveryFlow
        ? recoveryErrorRedirect(origin)
        : loginErrorRedirect(origin, next, "session");
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("auth callback exchange", error.message);
      return recoveryFlow
        ? recoveryErrorRedirect(origin)
        : loginErrorRedirect(origin, next, "session");
    }
  } else {
    return recoveryFlow
      ? recoveryErrorRedirect(origin)
      : loginErrorRedirect(origin, next, "oauth");
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && !recoveryFlow) {
    await fillProfileFromOAuthMetadata(supabase, user);
  }

  // Cart stays in localStorage; CartProvider merges into DB cart after auth.
  // Checkout draft remains in sessionStorage. No open redirect: `next` validated.
  return NextResponse.redirect(new URL(next, origin));
}
