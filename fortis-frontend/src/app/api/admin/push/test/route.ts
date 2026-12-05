import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import {
  enqueueTestPushForAdmin,
  processPushOutbox,
} from "@/lib/commerce/admin-push";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Queues a test push for the requesting admin's device only.
 * Does not create an order or send merchant email.
 */
export async function POST(request: Request) {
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
    const json = (await request.json()) as { endpoint?: string };
    endpoint = typeof json.endpoint === "string" ? json.endpoint : null;
  } catch {
    endpoint = null;
  }

  const queued = await enqueueTestPushForAdmin(supabase, {
    userId: admin.userId,
    email: admin.email,
    endpoint,
  });
  if (!queued.ok) {
    return NextResponse.json({ error: queued.error }, { status: 400 });
  }

  const processed = await processPushOutbox(supabase, 10);
  return NextResponse.json({
    ok: true,
    enqueued: queued.enqueued,
    processed,
  });
}
