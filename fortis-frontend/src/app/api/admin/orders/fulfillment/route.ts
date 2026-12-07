import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { enqueueOrderEmail } from "@/lib/commerce/email";
import { scheduleCommerceOutboxDrain } from "@/lib/commerce/outbox-drain";
import { canTransitionFulfillment } from "@/lib/commerce/fulfillment-transitions";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  orderNumber: z.string().min(1),
  status: z.enum([
    "unfulfilled",
    "ready",
    "shipped",
    "delivered",
    "cancelled",
  ]),
  trackingUrl: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function POST(request: Request) {
  const originGate = assertSameOriginMutation(request);
  if (!originGate.ok) {
    return NextResponse.json(
      { error: originGate.error },
      { status: originGate.status }
    );
  }

  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase ni na voljo." }, { status: 503 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Preverite podatke." }, { status: 400 });
  }

  const { orderNumber, status, trackingUrl } = parsed.data;

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, order_number, email, full_name, fulfillment, subtotal_cents, shipping_cents, tax_cents, vat_rate_bps, vat_included_cents, total_cents, payment_status, fulfillment_status, tracking_url, shipping_address, user_id, paid_at, created_at"
    )
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Naročilo ni najdeno." }, { status: 404 });
  }

  if (order.payment_status !== "paid") {
    return NextResponse.json(
      { error: "Izpolnitev je dovoljena le za plačana naročila." },
      { status: 409 }
    );
  }

  if (status !== order.fulfillment_status) {
    if (!canTransitionFulfillment(order.fulfillment_status, status)) {
      return NextResponse.json(
        {
          error: `Prehod iz »${order.fulfillment_status}« v »${status}« ni dovoljen.`,
        },
        { status: 409 }
      );
    }
  }

  const { error } = await supabase
    .from("orders")
    .update({
      fulfillment_status: status,
      tracking_url: trackingUrl || order.tracking_url,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  if (error) {
    return NextResponse.json({ error: "Posodobitev ni uspela." }, { status: 500 });
  }

  if (status !== order.fulfillment_status) {
    const { data: items } = await supabase
      .from("order_items")
      .select(
        "product_name, brand, volume_label, quantity, unit_cents, line_cents, image_src"
      )
      .eq("order_id", order.id);

    const ctx = {
      orderId: order.id,
      orderNumber: order.order_number,
      email: order.email,
      fullName: order.full_name,
      fulfillment: order.fulfillment,
      subtotalCents: order.subtotal_cents,
      shippingCents: order.shipping_cents,
      taxCents: order.tax_cents ?? 0,
      vatRateBps: order.vat_rate_bps ?? null,
      vatIncludedCents: order.vat_included_cents ?? null,
      totalCents: order.total_cents,
      trackingUrl: trackingUrl || order.tracking_url,
      shippingAddress: order.shipping_address,
      userId: order.user_id,
      paidAt: order.paid_at,
      createdAt: order.created_at,
      items: items ?? [],
    };

    if (status === "ready") {
      await enqueueOrderEmail(supabase, "ready_for_pickup", ctx);
    }
    if (status === "shipped") {
      await enqueueOrderEmail(supabase, "shipped", ctx);
    }
    scheduleCommerceOutboxDrain({ emailLimit: 5, pushLimit: 5 });
  }

  return NextResponse.json({ ok: true });
}
