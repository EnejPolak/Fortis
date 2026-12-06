import { NextResponse } from "next/server";
import { z } from "zod";
import { quoteDeliveryShipping } from "@/lib/commerce/shipping";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const bodySchema = z.object({
  lines: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(50),
  country: z.string().trim().length(2).default("SI"),
});

/**
 * Public quote for checkout UI. Never accepts a client shipping amount.
 */
export async function POST(request: Request) {
  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Storitev ni na voljo." }, { status: 503 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljaven zahtevek." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Neveljavna košarica." }, { status: 400 });
  }

  const quote = await quoteDeliveryShipping(
    supabase,
    parsed.data.lines,
    parsed.data.country
  );

  if (!quote.ok) {
    return NextResponse.json(
      {
        ok: false,
        available: false,
        error: quote.error,
        code: quote.code,
      },
      { status: 200 }
    );
  }

  return NextResponse.json({
    ok: true,
    available: true,
    serviceId: quote.serviceId,
    label: quote.label,
    description: quote.description,
    cents: quote.cents,
    weightGrams: quote.weightGrams,
  });
}
