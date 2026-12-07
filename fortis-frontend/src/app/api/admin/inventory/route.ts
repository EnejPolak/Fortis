import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { getVariantByIdAsync } from "@/lib/commerce/catalog";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { enqueueRestockJobIfNeeded } from "@/lib/commerce/stock-alerts";
import { getServiceSupabase } from "@/lib/supabase/admin";

const bodySchema = z.object({
  variantId: z.string().min(1),
  slug: z.string().min(1),
  /** Available free stock (excludes active reservations). */
  stockQuantity: z.number().int().min(0).max(100000),
  isActive: z.boolean(),
  sku: z.string().trim().max(64).nullable().optional(),
  unitCents: z.number().int().min(0).nullable().optional(),
  catalogueCents: z.number().int().min(0).optional(),
  /** Packed retail unit weight in grams. null clears / leaves unshippable. */
  shippingWeightGrams: z.number().int().positive().max(100000).nullable().optional(),
  note: z.string().trim().min(1).max(500),
});

/**
 * Admin inventory update.
 * Sets product_inventory.stock_quantity (available units only).
 * Never modifies inventory_reservations.
 */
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
    const noteIssue = parsed.error.issues.some((i) => i.path.includes("note"));
    return NextResponse.json(
      {
        error: noteIssue
          ? "Razlog prilagoditve je obvezen."
          : "Količina mora biti nenegativno celo število.",
      },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!(await getVariantByIdAsync(data.variantId))) {
    return NextResponse.json({ error: "Neznana različica." }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from("product_inventory")
    .select("variant_id, stock_quantity, is_active")
    .eq("variant_id", data.variantId)
    .maybeSingle();

  const previousAvailable = existing?.stock_quantity ?? 0;
  const wasActive = existing?.is_active !== false;

  if (existing) {
    // Atomic adjust + audit row; does not touch reservations
    const { error: rpcError } = await supabase.rpc("admin_adjust_stock", {
      p_variant_id: data.variantId,
      p_new_quantity: data.stockQuantity,
      p_actor: admin.userId,
      p_note: data.note.trim(),
    });

    if (rpcError) {
      console.error("admin_adjust_stock", rpcError.message);
      return NextResponse.json(
        { error: "Posodobitev zaloge ni uspela." },
        { status: 500 }
      );
    }

    const { error } = await supabase
      .from("product_inventory")
      .update({
        is_active: data.isActive,
        sku: data.sku ?? null,
        unit_cents: data.unitCents ?? null,
        ...(data.shippingWeightGrams !== undefined
          ? { shipping_weight_grams: data.shippingWeightGrams }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("variant_id", data.variantId);

    if (error) {
      return NextResponse.json({ error: "Posodobitev ni uspela." }, { status: 500 });
    }
  } else {
    const { error } = await supabase.from("product_inventory").insert({
      variant_id: data.variantId,
      slug: data.slug,
      stock_quantity: data.stockQuantity,
      is_active: data.isActive,
      sku: data.sku ?? null,
      unit_cents: data.unitCents ?? null,
      shipping_weight_grams:
        data.shippingWeightGrams !== undefined
          ? data.shippingWeightGrams
          : null,
    });
    if (error) {
      console.error("inventory insert", error.message);
      return NextResponse.json({ error: "Vnos ni uspel." }, { status: 500 });
    }

    await supabase.from("stock_movements").insert({
      variant_id: data.variantId,
      delta: data.stockQuantity,
      reason: "admin_adjust",
      actor_user_id: admin.userId,
      note: data.note.trim(),
    });
  }

  // Restock path: 0 → >0 available units
  await enqueueRestockJobIfNeeded(
    supabase,
    data.variantId,
    previousAvailable,
    data.stockQuantity
  );

  // Activation with stock already on shelf (was inactive / newly active)
  if (
    data.isActive &&
    data.stockQuantity > 0 &&
    (!wasActive || !existing) &&
    previousAvailable > 0
  ) {
    const hour = new Date().toISOString().slice(0, 13);
    const { enqueueStockAlertJob } = await import(
      "@/lib/commerce/stock-alerts"
    );
    await enqueueStockAlertJob(
      supabase,
      data.variantId,
      "restock",
      `activate:${data.variantId}:${hour}`
    );
  }

  const { data: reservedRows } = await supabase
    .from("inventory_reservations")
    .select("quantity")
    .eq("variant_id", data.variantId)
    .eq("status", "active");

  const reserved = (reservedRows ?? []).reduce(
    (sum, r) => sum + (r.quantity ?? 0),
    0
  );

  return NextResponse.json({
    ok: true,
    available: data.stockQuantity,
    reserved,
    physical: data.stockQuantity + reserved,
  });
}
