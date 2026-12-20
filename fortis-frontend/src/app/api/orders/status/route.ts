import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hashToken } from "@/lib/commerce/order-number";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";

export type ConfirmationEmailStatus = "sent" | "queued" | "failed" | null;

/**
 * Coarse outbox state for the order-paid confirmation.
 * Only returned after guest-token or owner auth already passed.
 */
async function confirmationEmailStatus(
  supabase: SupabaseClient,
  orderId: string
): Promise<ConfirmationEmailStatus> {
  const { data } = await supabase
    .from("email_outbox")
    .select("status")
    .eq("order_id", orderId)
    .eq("template", "order_paid")
    .maybeSingle();

  if (!data?.status) return null;
  if (data.status === "sent") return "sent";
  if (data.status === "failed") return "failed";
  if (data.status === "pending" || data.status === "sending") return "queued";
  return null;
}

/**
 * Secure order lookup for confirmation page.
 * Requires either authenticated owner or guest access token.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const orderNumber = searchParams.get("order")?.trim();
  const token = searchParams.get("token")?.trim();

  if (!orderNumber) {
    return NextResponse.json({ error: "Manjka številka naročila." }, { status: 400 });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Storitev ni na voljo." }, { status: 503 });
  }

  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id, order_number, email, full_name, phone, fulfillment, shipping_address, billing_address, subtotal_cents, shipping_cents, tax_cents, vat_rate_bps, vat_included_cents, net_cents, total_cents, currency, payment_status, fulfillment_status, tracking_url, shipping_service_label, created_at, user_id, guest_access_token_hash, guest_access_token_expires_at"
    )
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (error || !order) {
    return NextResponse.json({ error: "Naročilo ni najdeno." }, { status: 404 });
  }

  let allowed = false;

  if (token && order.guest_access_token_hash) {
    const hash = await hashToken(token);
    const tokenOk = hash === order.guest_access_token_hash;
    const expiresAt = (order as { guest_access_token_expires_at?: string | null })
      .guest_access_token_expires_at;
    const notExpired =
      !expiresAt || new Date(expiresAt).getTime() > Date.now();
    allowed = tokenOk && notExpired;
  }

  if (!allowed) {
    const userClient = await createServerSupabase();
    const {
      data: { user },
    } = userClient ? await userClient.auth.getUser() : { data: { user: null } };
    if (user && order.user_id === user.id) {
      allowed = true;
    }
  }

  if (!allowed) {
    return NextResponse.json({ error: "Dostop zavrnjen." }, { status: 403 });
  }

  const { data: items } = await supabase
    .from("order_items")
    .select(
      "variant_id, slug, product_name, brand, volume_label, image_src, quantity, unit_cents, line_cents"
    )
    .eq("order_id", order.id);

  const emailStatus =
    order.payment_status === "paid"
      ? await confirmationEmailStatus(supabase, order.id)
      : null;

  const {
    guest_access_token_hash,
    user_id,
    id,
    ...safeOrder
  } = order;
  void guest_access_token_hash;
  void id;

  return NextResponse.json(
    {
      order: {
        ...safeOrder,
        is_account_order: Boolean(user_id),
      },
      items: items ?? [],
      confirmation_email_status: emailStatus,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    }
  );
}
