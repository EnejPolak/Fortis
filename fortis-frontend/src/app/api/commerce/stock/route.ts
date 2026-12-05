import { NextResponse } from "next/server";
import { getStockByVariantIds } from "@/lib/commerce/stock";
import { getServiceSupabase } from "@/lib/supabase/admin";

/**
 * Returns stock for variant ids.
 * When inventory rows exist: reported quantity (capped).
 * When inventory row is missing: 0 (never unlimited).
 * When Supabase is unconfigured: null (soft UI cap only — checkout will refuse).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const idsParam = searchParams.get("ids") ?? "";
  const ids = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);

  const supabase = getServiceSupabase();
  if (!supabase) {
    const stock: Record<string, number | null> = {};
    for (const id of ids) stock[id] = null;
    return NextResponse.json({ stock, mode: "untracked" });
  }

  if (ids.length === 0) {
    return NextResponse.json({ stock: {}, mode: "tracked" });
  }

  try {
    const stock = await getStockByVariantIds(ids);
    return NextResponse.json({ stock, mode: "tracked" });
  } catch {
    const stock: Record<string, number | null> = {};
    for (const id of ids) stock[id] = null;
    return NextResponse.json({ stock, mode: "untracked" });
  }
}
