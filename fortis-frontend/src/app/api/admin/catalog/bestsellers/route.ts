import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/commerce/admin";
import { replaceHomepageBestsellers } from "@/lib/catalog/admin-mutations";
import { HOMEPAGE_BESTSELLERS_MAX } from "@/lib/catalog/homepage-bestsellers";
import { listHomepageBestsellers, listProducts } from "@/lib/catalog/db";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  try {
    const [selected, catalog] = await Promise.all([
      listHomepageBestsellers(HOMEPAGE_BESTSELLERS_MAX),
      listProducts({ publication: "published", limit: 200, offset: 0 }),
    ]);

    return NextResponse.json({
      selected: selected.map((p) => ({
        id: p.id,
        name: p.name,
        brand: p.brandName,
        slug: p.slug,
      })),
      available: catalog.items
        .filter((p) => p.publicationStatus === "published")
        .map((p) => ({
          id: p.id,
          name: p.name,
          brand: p.brand,
          slug: p.slug,
        })),
    });
  } catch (err) {
    console.error("bestsellers GET", err);
    return NextResponse.json(
      { error: "Seznama ni mogoče naložiti." },
      { status: 500 }
    );
  }
}

const bodySchema = z.object({
  productIds: z.array(z.string().uuid()).max(HOMEPAGE_BESTSELLERS_MAX),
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Neveljavno telo zahteve." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Izberi do ${HOMEPAGE_BESTSELLERS_MAX} parfumov.` },
      { status: 400 }
    );
  }

  try {
    const result = await replaceHomepageBestsellers(parsed.data.productIds);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json({ ok: true, productIds: result.productIds });
  } catch (err) {
    console.error("bestsellers POST", err);
    return NextResponse.json({ error: "Shranjevanje ni uspelo." }, { status: 500 });
  }
}
