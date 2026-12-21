import { NextResponse } from "next/server";
import { z } from "zod";
import { hashToken } from "@/lib/commerce/stock-alerts";
import { createServerSupabase } from "@/lib/supabase/server";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site";
import { enforceRateLimit } from "@/lib/commerce/rate-limit";

export const runtime = "nodejs";

function htmlPage(title: string, body: string) {
  return `<!DOCTYPE html><html lang="sl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${title}</title>
  <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101211;color:#F3F3ED;font-family:system-ui,sans-serif;padding:1.5rem;text-align:center}
  a{color:#A3A078}</style></head><body><div>${body}</div></body></html>`;
}

async function cancelByToken(token: string) {
  const supabase = getServiceSupabase();
  if (!supabase) return { ok: false as const, error: "unavailable" };
  const hash = hashToken(token);
  const { data: sub } = await supabase
    .from("stock_alert_subscriptions")
    .select("id, status, product_slug")
    .eq("cancel_token_hash", hash)
    .maybeSingle();
  if (!sub) return { ok: false as const, error: "invalid" };
  if (sub.status === "cancelled") {
    return { ok: true as const, slug: sub.product_slug, already: true };
  }
  await supabase
    .from("stock_alert_subscriptions")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", sub.id);
  return { ok: true as const, slug: sub.product_slug, already: false };
}

/** Secure email cancellation link (GET). */
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  const site = getSiteUrl();
  if (!token) {
    return new NextResponse(
      htmlPage(
        "Preklic",
        `<p>Povezava ni veljavna.</p><p><a href="${site}">Nazaj</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const result = await cancelByToken(token);
  if (!result.ok) {
    return new NextResponse(
      htmlPage(
        "Preklic",
        `<p>Povezava ni veljavna.</p><p><a href="${site}">Nazaj</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  return new NextResponse(
    htmlPage(
      "Preklicano",
      `<p>Obvestilo o zalogi je preklicano.</p><p><a href="${site}">Nazaj v trgovino</a></p>`
    ),
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

const bodySchema = z.object({
  subscriptionId: z.string().uuid(),
});

/** Authenticated account cancellation (own subscriptions only). */
export async function POST(request: Request) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limited = await enforceRateLimit(`stock-alert-cancel:${ip}`, {
    limit: 30,
    windowMs: 60_000,
    distributed: true,
  });
  if (!limited.ok) {
    return NextResponse.json({ error: "Preveč zahtevkov." }, { status: 429 });
  }

  const userClient = await createServerSupabase();
  if (!userClient) {
    return NextResponse.json({ error: "Storitev ni na voljo." }, { status: 503 });
  }
  const {
    data: { user },
  } = await userClient.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Prijava je obvezna." }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Storitev ni na voljo." }, { status: 503 });
  }

  const { data: sub } = await supabase
    .from("stock_alert_subscriptions")
    .select("id, user_id, email, status")
    .eq("id", parsed.data.subscriptionId)
    .maybeSingle();

  if (!sub) {
    return NextResponse.json({ error: "Ni najdeno." }, { status: 404 });
  }

  const owns =
    sub.user_id === user.id ||
    (user.email && sub.email === user.email.toLowerCase());
  if (!owns) {
    return NextResponse.json({ error: "Ni dovoljeno." }, { status: 403 });
  }

  if (sub.status !== "cancelled") {
    await supabase
      .from("stock_alert_subscriptions")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", sub.id);
  }

  return NextResponse.json({ ok: true });
}
