import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import { sendImmediateTestPushForAdmin } from "@/lib/commerce/admin-push";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

export const runtime = "nodejs";

/**
 * Immediately sends a test push to the requesting admin's current device only.
 * Does not create an order. Order pushes stay on the durable outbox + cron.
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

  let endpoint = "";
  try {
    const json = (await request.json()) as { endpoint?: string };
    endpoint = typeof json.endpoint === "string" ? json.endpoint.trim() : "";
  } catch {
    endpoint = "";
  }

  if (!endpoint) {
    return NextResponse.json(
      {
        error:
          "Na tej napravi ni lokalne push naročnine. Najprej omogočite obvestila v nameščeni Admin PWA.",
        needsResubscribe: true,
      },
      { status: 400 }
    );
  }

  const result = await sendImmediateTestPushForAdmin(supabase, {
    userId: admin.userId,
    email: admin.email,
    endpoint,
  });

  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        needsResubscribe: Boolean(result.needsResubscribe),
        statusCode: result.statusCode ?? null,
        providerAccepted: false,
      },
      { status: result.needsResubscribe ? 409 : 502 }
    );
  }

  // Provider accepted the message (e.g. Apple 201). Device display is not confirmed here.
  return NextResponse.json({
    ok: true,
    providerAccepted: true,
    statusCode: result.statusCode,
    deviceDisplayConfirmed: false,
    acceptedAt: new Date().toISOString(),
    path: "immediate",
  });
}
