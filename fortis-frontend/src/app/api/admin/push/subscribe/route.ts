import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/commerce/admin";
import {
  disableAdminPushSubscription,
  getVapidPublicKey,
  isWebPushConfigured,
  parsePushSubscription,
  upsertAdminPushSubscription,
} from "@/lib/commerce/admin-push";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: admin.error }, { status: admin.status });
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase ni na voljo." }, { status: 503 });
  }

  const { data } = await supabase
    .from("admin_push_subscriptions")
    .select("id, endpoint, enabled, updated_at")
    .eq("user_id", admin.userId)
    .eq("enabled", true)
    .is("revoked_at", null)
    .order("updated_at", { ascending: false });

  return NextResponse.json({
    configured: isWebPushConfigured(),
    publicKey: getVapidPublicKey(),
    subscriptions: (data ?? []).map((row) => ({
      id: row.id,
      enabled: row.enabled,
      updatedAt: row.updated_at,
      // Never return full endpoint keys to the client list beyond a hint.
      endpointHost: safeHost(row.endpoint),
    })),
  });
}

function safeHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return "unknown";
  }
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
  if (!isWebPushConfigured()) {
    return NextResponse.json(
      { error: "Web Push ni konfiguriran." },
      { status: 503 }
    );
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

  const parsed = parsePushSubscription(
    json && typeof json === "object" && "subscription" in json
      ? (json as { subscription: unknown }).subscription
      : json
  );
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const result = await upsertAdminPushSubscription(supabase, {
    userId: admin.userId,
    email: admin.email,
    subscription: parsed.value,
    userAgent: request.headers.get("user-agent"),
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true, id: result.id });
}

export async function DELETE(request: Request) {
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
    const json = (await request.json()) as { endpoint?: string };
    endpoint = typeof json.endpoint === "string" ? json.endpoint : null;
  } catch {
    endpoint = null;
  }

  const result = await disableAdminPushSubscription(supabase, {
    userId: admin.userId,
    endpoint,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({ ok: true, disabled: result.disabled });
}
