import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimit } from "@/lib/commerce/rate-limit";
import {
  CONFIRM_TTL_MS,
  createSecureToken,
  genericSubscribeMessage,
  isVariantSoldOutForSubscribe,
  normalizeEmail,
  sendConfirmEmail,
} from "@/lib/commerce/stock-alerts";
import { createServerSupabase } from "@/lib/supabase/server";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const bodySchema = z.object({
  variantId: z.string().min(1).max(120),
  email: z.string().min(3).max(254),
});

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

/**
 * Public subscribe endpoint. Always returns a generic success message.
 * Guests get a confirmation email; verified matching account emails activate immediately.
 */
export async function POST(request: Request) {
  const ip = clientIp(request);
  const limitedIp = await enforceRateLimit(`stock-alert:ip:${ip}`, {
    limit: 10,
    windowMs: 60_000,
    distributed: true,
  });
  if (!limitedIp.ok) {
    return NextResponse.json(
      { ok: true, message: genericSubscribeMessage() },
      { status: 200, headers: { "Retry-After": String(limitedIp.retryAfterSec) } }
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { ok: true, message: genericSubscribeMessage() },
      { status: 200 }
    );
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Neveljavni podatki." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  if (!email) {
    return NextResponse.json(
      { ok: false, error: "Vnesite veljaven e-poštni naslov." },
      { status: 400 }
    );
  }

  const limitedEmail = await enforceRateLimit(`stock-alert:email:${email}`, {
    limit: 5,
    windowMs: 60 * 60 * 1000,
    distributed: true,
  });
  if (!limitedEmail.ok) {
    return NextResponse.json(
      { ok: true, message: genericSubscribeMessage() },
      { status: 200 }
    );
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Storitev trenutno ni na voljo." },
      { status: 503 }
    );
  }

  const soldOut = await isVariantSoldOutForSubscribe(
    supabase,
    parsed.data.variantId
  );
  if (!soldOut.ok) {
    // Generic — do not leak stock/email existence details aggressively
    return NextResponse.json(
      { ok: true, message: genericSubscribeMessage() },
      { status: 200 }
    );
  }

  const userClient = await createServerSupabase();
  const user = userClient
    ? (await userClient.auth.getUser()).data.user
    : null;

  const accountEmail = user?.email?.toLowerCase() ?? null;
  const emailConfirmed = Boolean(
    user?.email_confirmed_at || user?.confirmed_at
  );
  const verifiedMatch =
    Boolean(user) &&
    Boolean(accountEmail) &&
    accountEmail === email &&
    emailConfirmed;

  const cancel = createSecureToken();
  const confirm = createSecureToken();

  // Existing active/pending → treat as success without revealing
  const { data: existing } = await supabase
    .from("stock_alert_subscriptions")
    .select("id, status")
    .eq("email", email)
    .eq("variant_id", parsed.data.variantId)
    .in("status", ["pending_confirmation", "active"])
    .maybeSingle();

  if (existing) {
    return NextResponse.json({
      ok: true,
      message: verifiedMatch
        ? "Obvestili vas bomo, ko bo parfum spet na zalogi."
        : genericSubscribeMessage(),
      confirmed: existing.status === "active",
    });
  }

  if (verifiedMatch) {
    const { error } = await supabase.from("stock_alert_subscriptions").insert({
      variant_id: parsed.data.variantId,
      product_slug: soldOut.slug,
      email,
      user_id: user!.id,
      status: "active",
      cancel_token_hash: cancel.hash,
      confirmed_at: new Date().toISOString(),
    });
    if (error && error.code !== "23505") {
      console.error("stock_alert insert", error.message);
      return NextResponse.json(
        { ok: false, error: "Naročnina ni uspela." },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      message: "Obvestili vas bomo, ko bo parfum spet na zalogi.",
      confirmed: true,
    });
  }

  const { data: created, error } = await supabase
    .from("stock_alert_subscriptions")
    .insert({
      variant_id: parsed.data.variantId,
      product_slug: soldOut.slug,
      email,
      user_id: user?.id ?? null,
      status: "pending_confirmation",
      confirm_token_hash: confirm.hash,
      confirm_expires_at: new Date(Date.now() + CONFIRM_TTL_MS).toISOString(),
      cancel_token_hash: cancel.hash,
    })
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({
        ok: true,
        message: genericSubscribeMessage(),
      });
    }
    console.error("stock_alert insert", error.message);
    return NextResponse.json(
      { ok: false, error: "Naročnina ni uspela." },
      { status: 500 }
    );
  }

  if (created?.id) {
    await sendConfirmEmail(supabase, {
      email,
      subscriptionId: created.id,
      productName: soldOut.name,
      volumeLabel: soldOut.volumeLabel,
      confirmRaw: confirm.raw,
    }).catch((err) => console.error("confirm email", err));
  }

  return NextResponse.json({
    ok: true,
    message: genericSubscribeMessage(),
    needsConfirmation: true,
  });
}
