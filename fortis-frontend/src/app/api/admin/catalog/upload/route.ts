import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { getServiceSupabase } from "@/lib/supabase/admin";
import {
  CATALOG_IMAGE_CACHE_CONTROL,
  optimizeCatalogImage,
  versionedCatalogStoragePath,
} from "@/lib/catalog/image-optimize";
import { randomUUID } from "node:crypto";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
]);

function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  if (buf.length >= 6 && buf.toString("ascii", 0, 3) === "GIF") {
    return "image/gif";
  }
  return null;
}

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
  const file = form.get("file");
  const productIdRaw = String(form.get("productId") ?? "").trim();
  const productId = productIdRaw
    ? /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        productIdRaw
      )
      ? productIdRaw
      : null
    : null;
  if (productIdRaw && !productId) {
    return NextResponse.json(
      { error: "Neveljaven productId." },
      { status: 400 }
    );
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Datoteka manjka." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Datoteka mora biti do 5 MB." },
      { status: 400 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sniffed = sniffMime(buf);
  const mime = sniffed && ALLOWED.has(sniffed) ? sniffed : null;
  if (!mime) {
    return NextResponse.json(
      { error: "Dovoljeni formati: JPEG, PNG, WebP, GIF." },
      { status: 400 }
    );
  }

  let optimized;
  try {
    optimized = await optimizeCatalogImage(buf);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Slike ni bilo mogoče obdelati.",
      },
      { status: 400 }
    );
  }

  const storagePath = versionedCatalogStoragePath(
    productId,
    optimized.extension,
    randomUUID()
  );

  const { error: uploadError } = await supabase.storage
    .from("catalog")
    .upload(storagePath, optimized.buffer, {
      contentType: optimized.contentType,
      cacheControl: CATALOG_IMAGE_CACHE_CONTROL,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: `Nalaganje ni uspelo: ${uploadError.message}` },
      { status: 500 }
    );
  }

  const { data: pub } = supabase.storage.from("catalog").getPublicUrl(storagePath);
  const publicUrl = pub.publicUrl;

  if (productId) {
    const { data: existing } = await supabase
      .from("product_images")
      .select("id")
      .eq("product_id", productId);
    // New admin uploads become the main storefront image.
    if (existing?.length) {
      await supabase
        .from("product_images")
        .update({ is_primary: false })
        .eq("product_id", productId);
    }
    const { data: row, error } = await supabase
      .from("product_images")
      .insert({
        product_id: productId,
        storage_path: storagePath,
        public_url: publicUrl,
        alt_text: "",
        sort_order: existing?.length ?? 0,
        is_primary: true,
      })
      .select("*")
      .single();
    if (error) {
      // Do not leave orphan without record — best-effort remove upload
      await supabase.storage.from("catalog").remove([storagePath]);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await supabase
      .from("products")
      .update({
        image_src: publicUrl,
        updated_at: new Date().toISOString(),
        admin_revised_at: new Date().toISOString(),
      })
      .eq("id", productId);
    return NextResponse.json({ ok: true, image: row, publicUrl, storagePath });
  }

  return NextResponse.json({ ok: true, storagePath, publicUrl });
}
