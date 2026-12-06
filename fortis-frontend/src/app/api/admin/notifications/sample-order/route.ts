import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import { sendSampleOrderNotification } from "@/lib/commerce/sample-order-notification";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Admin-only: send a sample merchant order email + current-device push.
 * Does not create an order, change inventory, charge Stripe, or email customers.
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

  let endpoint: string | null = null;
  try {
    const json = (await request.json()) as { endpoint?: string | null };
    endpoint =
      typeof json.endpoint === "string" && json.endpoint.trim()
        ? json.endpoint.trim()
        : null;
  } catch {
    endpoint = null;
  }

  const result = await sendSampleOrderNotification(supabase, {
    userId: admin.userId,
    email: admin.email,
    endpoint,
  });

  if (result.rateLimited) {
    return NextResponse.json(
      {
        error: result.email.error ?? "Preveč zahtevkov. Poskusite znova kmalu.",
        rateLimited: true,
        email: result.email,
        push: result.push,
      },
      { status: 429 }
    );
  }

  // Channels are independent — HTTP 200 even if one channel failed.
  return NextResponse.json({
    ok: true,
    requestId: result.requestId,
    rateLimited: false,
    email: result.email,
    push: result.push,
  });
}
