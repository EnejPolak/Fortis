import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import {
  productUpsertSchema,
  upsertProduct,
} from "@/lib/catalog/admin-mutations";
import { listProducts, getProductById } from "@/lib/catalog/db";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

export async function GET(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (id) {
    const product = await getProductById(id);
    if (!product) {
      return NextResponse.json({ error: "Ni najdeno." }, { status: 404 });
    }
    return NextResponse.json({ product });
  }

  const publication = (searchParams.get("publication") ?? "all") as
    | "all"
    | "draft"
    | "published"
    | "archived";
  const search = searchParams.get("q") ?? undefined;
  const brandSlug = searchParams.get("brand") ?? undefined;
  const page = Math.max(1, Number(searchParams.get("page") ?? "1") || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? "40") || 40));
  const offset = (page - 1) * limit;

  const { items, total } = await listProducts({
    publication,
    search,
    brandSlug: brandSlug || undefined,
    limit,
    offset,
  });

  return NextResponse.json({ items, total, page, limit });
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

  const parsed = productUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Preverite vnosna polja.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await upsertProduct(parsed.data);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, product: result.product });
  } catch (err) {
    console.error("catalog upsert", err);
    return NextResponse.json({ error: "Shranjevanje ni uspelo." }, { status: 500 });
  }
}
