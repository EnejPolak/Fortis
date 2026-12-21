import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import { brandUpsertSchema, upsertBrand } from "@/lib/catalog/admin-mutations";
import { listBrands } from "@/lib/catalog/db";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }
  const brands = await listBrands();
  return NextResponse.json({ brands });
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljavno telo zahteve." }, { status: 400 });
  }

  const parsed = brandUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Preverite vnosna polja.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await upsertBrand(parsed.data);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, id: result.id });
  } catch (err) {
    console.error("brand upsert", err);
    return NextResponse.json({ error: "Shranjevanje ni uspelo." }, { status: 500 });
  }
}
