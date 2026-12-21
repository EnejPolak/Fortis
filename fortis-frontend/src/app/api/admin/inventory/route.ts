import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { getVariantByIdAsync } from "@/lib/commerce/catalog";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { enqueueRestockJobIfNeeded } from "@/lib/commerce/stock-alerts";
import { getServiceSupabase } from "@/lib/supabase/admin";
import {
  revalidatePublicCatalog,
  revalidateStorefrontStock,
} from "@/lib/catalog/revalidate-catalog";

const DEFAULT_STOCK_NOTE = "Ročna sprememba zaloge";

const bodySchema = z.object({
  variantId: z.string().min(1),
  slug: z.string().min(1),
  /** Available free stock (excludes active reservations). */
  stockQuantity: z.number().int().min(0).max(100000),
  /** Available qty when the panel opened — used for stale-edit protection. */
  expectedAvailable: z.number().int().min(0).max(100000),
  /** Optional free-text note; empty → automatic audit reason. */
  note: z.string().trim().max(500).optional().nullable(),
  /**
   * When true, also persist SKU / price / weight / activity.
   * Quantity-only saves must omit this (or false) so meta is untouched.
   */
  updateAdvanced: z.boolean().optional().default(false),
  isActive: z.boolean().optional(),
  sku: z.string().trim().max(64).nullable().optional(),
  unitCents: z.number().int().min(0).nullable().optional(),
  catalogueCents: z.number().int().min(0).optional(),
  shippingWeightGrams: z
    .number()
    .int()
    .positive()
    .max(100000)
    .nullable()
    .optional(),
});

function buildAuditNote(optionalNote: string | null | undefined): string {
  const extra = optionalNote?.trim();
  if (!extra) return DEFAULT_STOCK_NOTE;
  return `${DEFAULT_STOCK_NOTE} — ${extra}`;
}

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
    return NextResponse.json(
      { error: "Količina mora biti nenegativno celo število." },
      { status: 400 }
    );
  }

  const data = parsed.data;
  if (!(await getVariantByIdAsync(data.variantId))) {
    return NextResponse.json({ error: "Neznana različica." }, { status: 400 });
  }

  if (data.updateAdvanced && typeof data.isActive !== "boolean") {
    return NextResponse.json(
      { error: "Manjka status aktivnosti." },
      { status: 400 }
    );
  }

  const { data: existing } = await supabase
    .from("product_inventory")
    .select("variant_id, stock_quantity, is_active")
    .eq("variant_id", data.variantId)
    .maybeSingle();

  const previousAvailable = existing?.stock_quantity ?? 0;
  const wasActive = existing?.is_active !== false;
  const auditNote = buildAuditNote(data.note);

  if (existing) {
    if (previousAvailable !== data.expectedAvailable) {
      const { data: reservedRows } = await supabase
        .from("inventory_reservations")
        .select("quantity")
        .eq("variant_id", data.variantId)
        .eq("status", "active");
      const reserved = (reservedRows ?? []).reduce(
        (sum, r) => sum + (r.quantity ?? 0),
        0
      );
      return NextResponse.json(
        {
          error:
            "Zaloga se je medtem spremenila. Preglejte osvežene vrednosti in poskusite znova.",
          code: "STALE_STOCK",
          available: previousAvailable,
          reserved,
          physical: previousAvailable + reserved,
        },
        { status: 409 }
      );
    }

    // Atomic adjust + audit row; does not touch reservations
    const { error: rpcError } = await supabase.rpc("admin_adjust_stock", {
      p_variant_id: data.variantId,
      p_new_quantity: data.stockQuantity,
      p_actor: admin.userId,
      p_note: auditNote,
      p_expected_quantity: data.expectedAvailable,
    });

    if (rpcError) {
      console.error("admin_adjust_stock", rpcError.message);
      if (/STALE_STOCK/i.test(rpcError.message)) {
        const { data: fresh } = await supabase
          .from("product_inventory")
          .select("stock_quantity")
          .eq("variant_id", data.variantId)
          .maybeSingle();
        const available = fresh?.stock_quantity ?? previousAvailable;
        const { data: reservedRows } = await supabase
          .from("inventory_reservations")
          .select("quantity")
          .eq("variant_id", data.variantId)
          .eq("status", "active");
        const reserved = (reservedRows ?? []).reduce(
          (sum, r) => sum + (r.quantity ?? 0),
          0
        );
        return NextResponse.json(
          {
            error:
              "Zaloga se je medtem spremenila. Preglejte osvežene vrednosti in poskusite znova.",
            code: "STALE_STOCK",
            available,
            reserved,
            physical: available + reserved,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "Posodobitev zaloge ni uspela." },
        { status: 500 }
      );
    }

    if (data.updateAdvanced) {
      const { error } = await supabase
        .from("product_inventory")
        .update({
          is_active: data.isActive!,
          sku: data.sku ?? null,
          unit_cents: data.unitCents ?? null,
          ...(data.shippingWeightGrams !== undefined
            ? { shipping_weight_grams: data.shippingWeightGrams }
            : {}),
          updated_at: new Date().toISOString(),
        })
        .eq("variant_id", data.variantId);

      if (error) {
        return NextResponse.json(
          { error: "Posodobitev dodatnih nastavitev ni uspela." },
          { status: 500 }
        );
      }
    }
  } else {
    if (data.expectedAvailable !== 0) {
      return NextResponse.json(
        {
          error:
            "Zaloga se je medtem spremenila. Preglejte osvežene vrednosti in poskusite znova.",
          code: "STALE_STOCK",
          available: previousAvailable,
          reserved: 0,
          physical: previousAvailable,
        },
        { status: 409 }
      );
    }

    const isActive = data.updateAdvanced
      ? Boolean(data.isActive)
      : true;

    const { error } = await supabase.from("product_inventory").insert({
      variant_id: data.variantId,
      slug: data.slug,
      stock_quantity: data.stockQuantity,
      is_active: isActive,
      sku: data.updateAdvanced ? (data.sku ?? null) : null,
      unit_cents: data.updateAdvanced ? (data.unitCents ?? null) : null,
      shipping_weight_grams:
        data.updateAdvanced && data.shippingWeightGrams !== undefined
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
      note: `${auditNote} (0 → ${data.stockQuantity})`,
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
  const nextActive = data.updateAdvanced
    ? Boolean(data.isActive)
    : wasActive;
  if (
    nextActive &&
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

  if (data.updateAdvanced) {
    // Price, SKU or active-state changes affect catalog HTML, not only stock.
    revalidatePublicCatalog(data.slug);
  } else {
    revalidateStorefrontStock(data.slug);
  }

  return NextResponse.json({
    ok: true,
    available: data.stockQuantity,
    reserved,
    physical: data.stockQuantity + reserved,
  });
}
