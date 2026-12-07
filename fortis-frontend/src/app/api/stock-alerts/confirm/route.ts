import { NextResponse } from "next/server";
import {
  enqueueStockAlertJob,
  hashToken,
  isVariantNotifyEligible,
} from "@/lib/commerce/stock-alerts";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site";

export const runtime = "nodejs";

function htmlPage(title: string, body: string) {
  return `<!DOCTYPE html><html lang="sl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${title}</title>
  <style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101211;color:#F3F3ED;font-family:system-ui,sans-serif;padding:1.5rem;text-align:center}
  a{color:#A3A078}</style></head><body><div>${body}</div></body></html>`;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token")?.trim() ?? "";
  const site = getSiteUrl();

  if (!token) {
    return new NextResponse(
      htmlPage(
        "Potrditev",
        `<p>Povezava ni veljavna.</p><p><a href="${site}">Nazaj v trgovino</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return new NextResponse(
      htmlPage("Potrditev", `<p>Storitev trenutno ni na voljo.</p>`),
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  const hash = hashToken(token);
  const { data: sub } = await supabase
    .from("stock_alert_subscriptions")
    .select("id, status, confirm_expires_at, variant_id, product_slug")
    .eq("confirm_token_hash", hash)
    .maybeSingle();

  if (!sub) {
    return new NextResponse(
      htmlPage(
        "Potrditev",
        `<p>Povezava ni veljavna ali je že uporabljena.</p><p><a href="${site}">Nazaj v trgovino</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (sub.status === "active" || sub.status === "notified") {
    return new NextResponse(
      htmlPage(
        "Potrjeno",
        `<p>E-pošta je že potrjena.</p><p><a href="${site}/parfum/${encodeURIComponent(sub.product_slug)}">Odpri parfum</a></p>`
      ),
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (sub.status !== "pending_confirmation") {
    return new NextResponse(
      htmlPage(
        "Potrditev",
        `<p>Te naročnine ni mogoče potrditi.</p><p><a href="${site}">Nazaj</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  if (
    sub.confirm_expires_at &&
    new Date(sub.confirm_expires_at).getTime() < Date.now()
  ) {
    return new NextResponse(
      htmlPage(
        "Povezava potekla",
        `<p>Povezava za potrditev je potekla. Oddajte naročnino znova.</p><p><a href="${site}/parfum/${encodeURIComponent(sub.product_slug)}">Odpri parfum</a></p>`
      ),
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }

  await supabase
    .from("stock_alert_subscriptions")
    .update({
      status: "active",
      confirmed_at: new Date().toISOString(),
      confirm_token_hash: null,
      confirm_expires_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sub.id);

  // If already in stock at confirmation time, enqueue notify job
  const eligible = await isVariantNotifyEligible(supabase, sub.variant_id);
  if (eligible.ok) {
    await enqueueStockAlertJob(
      supabase,
      sub.variant_id,
      "confirm_available",
      `confirm_available:${sub.id}`
    );
  }

  return new NextResponse(
    htmlPage(
      "Potrjeno",
      `<p>E-pošta je potrjena.</p><p>Obvestili vas bomo, ko bo parfum spet na zalogi.</p><p><a href="${site}/parfum/${encodeURIComponent(sub.product_slug)}">Odpri parfum</a></p>`
    ),
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
