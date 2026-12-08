import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import { ORDER_INVOICE_BUCKET } from "@/lib/commerce/invoice";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Authorized PDF preview/download. Never returns a permanent public URL.
 * Optionally issues a short-lived signed URL when `?signed=1`.
 */
export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase ni na voljo." }, { status: 503 });
  }

  const url = new URL(request.url);
  const orderNumber = (url.searchParams.get("orderNumber") ?? "").trim();
  const versionId = (url.searchParams.get("versionId") ?? "").trim();
  const disposition =
    url.searchParams.get("disposition") === "attachment"
      ? "attachment"
      : "inline";
  const wantSigned = url.searchParams.get("signed") === "1";

  if (!orderNumber || !versionId) {
    return NextResponse.json({ error: "Manjkajo parametri." }, { status: 400 });
  }

  const { data: order } = await supabase
    .from("orders")
    .select("id")
    .eq("order_number", orderNumber)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Naročilo ni najdeno." }, { status: 404 });
  }

  const { data: version } = await supabase
    .from("order_invoice_versions")
    .select(
      "id, order_id, storage_bucket, storage_path, original_filename"
    )
    .eq("id", versionId)
    .maybeSingle();

  if (!version || version.order_id !== order.id) {
    return NextResponse.json({ error: "Račun ni najden." }, { status: 404 });
  }

  const bucket = version.storage_bucket || ORDER_INVOICE_BUCKET;

  if (wantSigned) {
    const { data: signed, error: signError } = await supabase.storage
      .from(bucket)
      .createSignedUrl(version.storage_path, 60);
    if (signError || !signed?.signedUrl) {
      return NextResponse.json(
        { error: "Podpisana povezava ni na voljo." },
        { status: 500 }
      );
    }
    return NextResponse.json({
      ok: true,
      url: signed.signedUrl,
      expiresInSeconds: 60,
    });
  }

  const { data: fileData, error: downloadError } = await supabase.storage
    .from(bucket)
    .download(version.storage_path);

  if (downloadError || !fileData) {
    return NextResponse.json(
      { error: "Prenos ni uspel." },
      { status: 500 }
    );
  }

  const buf = Buffer.from(await fileData.arrayBuffer());
  const safeName = version.original_filename.replace(/"/g, "");

  return new NextResponse(buf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(buf.length),
      "Content-Disposition": `${disposition}; filename="${safeName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
