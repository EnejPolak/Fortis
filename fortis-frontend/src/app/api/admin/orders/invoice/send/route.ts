import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { enqueueInvoiceEmail } from "@/lib/commerce/email";
import {
  ORDER_INVOICE_BUCKET,
  invoiceSendDedupeKey,
  orderAllowsInvoiceUpload,
} from "@/lib/commerce/invoice";
import { scheduleCommerceOutboxDrain } from "@/lib/commerce/outbox-drain";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  orderNumber: z.string().min(1),
  /** Stable UUID for this click — retries with the same id are idempotent. */
  sendOperationId: z.string().uuid(),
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

  const { orderNumber, sendOperationId } = parsed.data;
  const dedupeKey = invoiceSendDedupeKey(sendOperationId);

  const { data: existingSend } = await supabase
    .from("order_invoice_sends")
    .select(
      "id, status, created_at, provider_accepted_at, email_outbox_id, invoice_version_id"
    )
    .eq("send_operation_id", sendOperationId)
    .maybeSingle();

  if (existingSend) {
    return NextResponse.json({
      ok: true,
      duplicate: true,
      send: {
        id: existingSend.id,
        status: existingSend.status,
        createdAt: existingSend.created_at,
        providerAcceptedAt: existingSend.provider_accepted_at,
      },
    });
  }

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, order_number, email, full_name, payment_status, paid_at, current_invoice_version_id"
    )
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Naročilo ni najdeno." }, { status: 404 });
  }

  if (
    !orderAllowsInvoiceUpload({
      paymentStatus: order.payment_status,
      paidAt: order.paid_at,
    })
  ) {
    return NextResponse.json(
      { error: "Račun lahko pošljete le za naročila s potrjenim plačilom." },
      { status: 409 }
    );
  }

  if (!order.current_invoice_version_id) {
    return NextResponse.json(
      { error: "Najprej naložite PDF računa." },
      { status: 409 }
    );
  }

  const { data: version } = await supabase
    .from("order_invoice_versions")
    .select(
      "id, order_id, storage_bucket, storage_path, original_filename"
    )
    .eq("id", order.current_invoice_version_id)
    .maybeSingle();

  if (!version || version.order_id !== order.id) {
    return NextResponse.json(
      { error: "Trenutna različica računa ni na voljo." },
      { status: 409 }
    );
  }

  // Recipient always from the authorized order row — never from the client.
  const intendedEmail = String(order.email ?? "")
    .trim()
    .toLowerCase();
  if (!intendedEmail.includes("@")) {
    return NextResponse.json(
      { error: "Naročilo nima veljavnega e-poštnega naslova." },
      { status: 409 }
    );
  }

  const bucket = version.storage_bucket || ORDER_INVOICE_BUCKET;
  const { data: fileData, error: downloadError } = await supabase.storage
    .from(bucket)
    .download(version.storage_path);

  if (downloadError || !fileData) {
    return NextResponse.json(
      { error: "Prenos PDF iz shrambo ni uspel." },
      { status: 500 }
    );
  }

  const pdfBuf = Buffer.from(await fileData.arrayBuffer());
  const pdfBase64 = pdfBuf.toString("base64");

  const { data: sendRow, error: sendInsertError } = await supabase
    .from("order_invoice_sends")
    .insert({
      order_id: order.id,
      invoice_version_id: version.id,
      send_operation_id: sendOperationId,
      dedupe_key: dedupeKey,
      status: "queued",
      intended_email: intendedEmail,
      triggered_by: admin.userId,
    })
    .select("id, status, created_at")
    .single();

  if (sendInsertError || !sendRow) {
    if (sendInsertError?.code === "23505") {
      const { data: raced } = await supabase
        .from("order_invoice_sends")
        .select("id, status, created_at, provider_accepted_at")
        .eq("send_operation_id", sendOperationId)
        .maybeSingle();
      if (raced) {
        return NextResponse.json({
          ok: true,
          duplicate: true,
          send: {
            id: raced.id,
            status: raced.status,
            createdAt: raced.created_at,
            providerAcceptedAt: raced.provider_accepted_at,
          },
        });
      }
    }
    return NextResponse.json(
      { error: sendInsertError?.message ?? "Zapis pošiljanja ni uspel." },
      { status: 500 }
    );
  }

  const enqueued = await enqueueInvoiceEmail(supabase, {
    dedupeKey,
    orderId: order.id,
    toEmail: intendedEmail,
    ctx: {
      orderNumber: order.order_number,
      fullName: order.full_name ?? "",
      filename: version.original_filename,
    },
    pdfBase64,
    filename: version.original_filename,
  });

  if (!enqueued.enqueued && enqueued.reason !== "duplicate") {
    await supabase
      .from("order_invoice_sends")
      .update({
        status: "failed",
        last_error: enqueued.reason ?? "enqueue_failed",
      })
      .eq("id", sendRow.id);
    return NextResponse.json(
      { error: "Vstavljanje v e-poštno vrsto ni uspelo." },
      { status: 500 }
    );
  }

  if (enqueued.outboxId) {
    await supabase
      .from("order_invoice_sends")
      .update({ email_outbox_id: enqueued.outboxId })
      .eq("id", sendRow.id);
  } else if (enqueued.reason === "duplicate") {
    const { data: existingOutbox } = await supabase
      .from("email_outbox")
      .select("id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (existingOutbox?.id) {
      await supabase
        .from("order_invoice_sends")
        .update({ email_outbox_id: existingOutbox.id })
        .eq("id", sendRow.id);
    }
  }

  scheduleCommerceOutboxDrain({ emailLimit: 3, pushLimit: 0 });

  return NextResponse.json({
    ok: true,
    send: {
      id: sendRow.id,
      status: "queued",
      createdAt: sendRow.created_at,
      providerAcceptedAt: null,
    },
  });
}
