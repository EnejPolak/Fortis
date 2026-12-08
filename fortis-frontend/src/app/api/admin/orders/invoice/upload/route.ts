import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import {
  ORDER_INVOICE_BUCKET,
  ORDER_INVOICE_CONTENT_TYPE,
  ORDER_INVOICE_MAX_BYTES,
  buildInvoiceStoragePath,
  isPdfBuffer,
  newInvoiceVersionId,
  orderAllowsInvoiceUpload,
  sanitizeInvoiceFilename,
  sha256Hex,
} from "@/lib/commerce/invoice";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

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

  const form = await request.formData();
  const orderNumber = String(form.get("orderNumber") ?? "").trim();
  const file = form.get("file");

  if (!orderNumber) {
    return NextResponse.json({ error: "Manjka številka naročila." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Datoteka manjka." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > ORDER_INVOICE_MAX_BYTES) {
    return NextResponse.json(
      {
        error: `PDF mora biti do ${ORDER_INVOICE_MAX_BYTES / (1024 * 1024)} MB (omejitev za e-poštne priloge).`,
      },
      { status: 400 }
    );
  }

  const { data: order } = await supabase
    .from("orders")
    .select("id, order_number, payment_status, paid_at")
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
      { error: "Račun lahko naložite le za naročila s potrjenim plačilom." },
      { status: 409 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (!isPdfBuffer(buf)) {
    return NextResponse.json(
      { error: "Datoteka ni veljaven PDF (preverjena vsebina, ne le končnica)." },
      { status: 400 }
    );
  }

  const { data: latest } = await supabase
    .from("order_invoice_versions")
    .select("version")
    .eq("order_id", order.id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = (latest?.version ?? 0) + 1;
  const versionId = newInvoiceVersionId();
  const storagePath = buildInvoiceStoragePath(order.id, versionId);
  const filename = sanitizeInvoiceFilename(file.name || "racun.pdf");
  const digest = sha256Hex(buf);

  const { error: uploadError } = await supabase.storage
    .from(ORDER_INVOICE_BUCKET)
    .upload(storagePath, buf, {
      contentType: ORDER_INVOICE_CONTENT_TYPE,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Nalaganje ni uspelo: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const { data: versionRow, error: insertError } = await supabase
    .from("order_invoice_versions")
    .insert({
      id: versionId,
      order_id: order.id,
      version: nextVersion,
      storage_bucket: ORDER_INVOICE_BUCKET,
      storage_path: storagePath,
      original_filename: filename,
      byte_size: buf.length,
      content_sha256: digest,
      uploaded_by: admin.userId,
    })
    .select(
      "id, version, original_filename, byte_size, uploaded_at, storage_path"
    )
    .single();

  if (insertError || !versionRow) {
    await supabase.storage.from(ORDER_INVOICE_BUCKET).remove([storagePath]);
    return NextResponse.json(
      { error: insertError?.message ?? "Zapis različice ni uspel." },
      { status: 500 }
    );
  }

  const { error: pointerError } = await supabase
    .from("orders")
    .update({
      current_invoice_version_id: versionId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  if (pointerError) {
    return NextResponse.json(
      { error: "Račun je naložen, a povezava na naročilo ni uspela." },
      { status: 500 }
    );
  }

  // Upload alone never enqueues email.
  return NextResponse.json({
    ok: true,
    version: {
      id: versionRow.id,
      version: versionRow.version,
      originalFilename: versionRow.original_filename,
      byteSize: versionRow.byte_size,
      uploadedAt: versionRow.uploaded_at,
    },
  });
}
