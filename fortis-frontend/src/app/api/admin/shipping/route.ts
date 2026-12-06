import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { isLiveDeliveryGateOpen } from "@/lib/commerce/shipping";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const POSTA_SI = "posta_si_domestic";

const bracketSchema = z.object({
  maxWeightGrams: z.number().int().positive().max(100_000),
  priceCents: z.number().int().min(0).max(1_000_000),
});

const bodySchema = z.object({
  transportPackagingGrams: z
    .number()
    .int()
    .min(0)
    .max(50_000)
    .nullable(),
  enabledInTest: z.boolean(),
  /** Live `enabled` requires SHIPPING_DELIVERY_ENABLED=true as well. */
  enabled: z.boolean(),
  effectiveAt: z.string().datetime().nullable().optional(),
  brackets: z.array(bracketSchema).max(40),
});

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase ni na voljo." }, { status: 503 });
  }

  const [{ data: settings }, { data: service }, { data: brackets }] =
    await Promise.all([
      supabase
        .from("shipping_settings")
        .select("transport_packaging_grams, updated_at")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("shipping_services")
        .select(
          "id, label, description, country_code, enabled, enabled_in_test, effective_at, updated_at"
        )
        .eq("id", POSTA_SI)
        .maybeSingle(),
      supabase
        .from("shipping_rate_brackets")
        .select("id, max_weight_grams, price_cents")
        .eq("service_id", POSTA_SI)
        .order("max_weight_grams", { ascending: true }),
    ]);

  const { count: missingWeights } = await supabase
    .from("product_inventory")
    .select("variant_id", { count: "exact", head: true })
    .eq("is_active", true)
    .is("shipping_weight_grams", null);

  return NextResponse.json({
    liveGateOpen: isLiveDeliveryGateOpen(),
    transportPackagingGrams: settings?.transport_packaging_grams ?? null,
    service: service
      ? {
          id: service.id,
          label: service.label,
          description: service.description,
          countryCode: service.country_code,
          enabled: service.enabled,
          enabledInTest: service.enabled_in_test,
          effectiveAt: service.effective_at,
        }
      : null,
    brackets: (brackets ?? []).map((b) => ({
      id: b.id,
      maxWeightGrams: b.max_weight_grams,
      priceCents: b.price_cents,
    })),
    activeVariantsMissingWeight: missingWeights ?? 0,
  });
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

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Neveljavni podatki dostave." }, { status: 400 });
  }

  const data = parsed.data;
  if (data.enabled && !isLiveDeliveryGateOpen()) {
    return NextResponse.json(
      {
        error:
          "Živa dostava zahteva SHIPPING_DELIVERY_ENABLED=true po potrditvi tarife in embalaže.",
      },
      { status: 400 }
    );
  }

  const weights = data.brackets.map((b) => b.maxWeightGrams);
  if (new Set(weights).size !== weights.length) {
    return NextResponse.json(
      { error: "Meje teže v tarifah morajo biti unikatne." },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();

  const { error: settingsError } = await supabase.from("shipping_settings").upsert({
    id: 1,
    transport_packaging_grams: data.transportPackagingGrams,
    updated_at: now,
  });
  if (settingsError) {
    console.error("shipping_settings", settingsError.message);
    return NextResponse.json({ error: "Nastavitev embalaže ni uspela." }, { status: 500 });
  }

  const { error: serviceError } = await supabase.from("shipping_services").upsert({
    id: POSTA_SI,
    label: "Dostava na naslov",
    description: "Pošta Slovenije — samo Slovenija.",
    country_code: "SI",
    enabled: data.enabled,
    enabled_in_test: data.enabledInTest,
    effective_at: data.effectiveAt ?? null,
    updated_at: now,
  });
  if (serviceError) {
    console.error("shipping_services", serviceError.message);
    return NextResponse.json({ error: "Storitev ni bila shranjena." }, { status: 500 });
  }

  const { error: deleteError } = await supabase
    .from("shipping_rate_brackets")
    .delete()
    .eq("service_id", POSTA_SI);
  if (deleteError) {
    console.error("shipping brackets delete", deleteError.message);
    return NextResponse.json({ error: "Tarif ni bilo mogoče posodobiti." }, { status: 500 });
  }

  if (data.brackets.length) {
    const { error: insertError } = await supabase.from("shipping_rate_brackets").insert(
      data.brackets.map((b) => ({
        service_id: POSTA_SI,
        max_weight_grams: b.maxWeightGrams,
        price_cents: b.priceCents,
      }))
    );
    if (insertError) {
      console.error("shipping brackets insert", insertError.message);
      return NextResponse.json({ error: "Tarif ni bilo mogoče shraniti." }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true });
}
