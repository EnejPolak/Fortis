import { createHash } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { enforceRateLimit } from "@/lib/commerce/rate-limit";
import { assertSameOriginMutation } from "@/lib/commerce/request-origin";
import {
  buildWithdrawalAckEmailHtml,
  buildWithdrawalAckEmailText,
  withdrawalAckSubject,
  type WithdrawalAckContext,
} from "@/lib/commerce/withdrawal-email";
import { getEmailTestRecipient, isResendConfigured } from "@/lib/commerce/email";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const bodySchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(200),
    orderNumber: z.string().trim().max(64).optional().or(z.literal("")),
    products: z.string().trim().max(2000).optional().or(z.literal("")),
    orderOrReceiptDate: z.string().trim().max(80).optional().or(z.literal("")),
    message: z.string().trim().max(2000).optional().or(z.literal("")),
  })
  .superRefine((data, ctx) => {
    const hasOrder = Boolean(data.orderNumber?.trim());
    const hasProducts = Boolean(data.products?.trim());
    if (!hasOrder && !hasProducts) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "IDENTIFY",
        path: ["products"],
      });
    }
  });

function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

function dedupeKey(input: {
  email: string;
  orderNumber: string;
  products: string;
  fullName: string;
  day: string;
}): string {
  const raw = [
    input.email.toLowerCase(),
    input.orderNumber.toLowerCase() || "no-order",
    input.products.toLowerCase().slice(0, 120) || "no-products",
    input.fullName.toLowerCase(),
    input.day,
  ].join("|");
  return `wd:${createHash("sha256").update(raw).digest("hex").slice(0, 40)}`;
}

/**
 * Online withdrawal notice (ZVPot-1A Art. 138.a).
 * Does not look up or expose orders; does not refund or cancel.
 */
export async function POST(request: Request) {
  const originGate = assertSameOriginMutation(request);
  if (!originGate.ok) {
    return NextResponse.json(
      { ok: false, error: originGate.error },
      { status: originGate.status }
    );
  }

  const ip = clientIp(request);
  const limitedIp = await enforceRateLimit(`withdrawal:ip:${ip}`, {
    limit: 8,
    windowMs: 60 * 60 * 1000,
    distributed: true,
  });
  if (!limitedIp.ok) {
    return NextResponse.json(
      { ok: false, error: "Preveč poskusov. Poskusite kasneje." },
      {
        status: 429,
        headers: { "Retry-After": String(limitedIp.retryAfterSec) },
      }
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Neveljavno telo zahteve." },
      { status: 400 }
    );
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    const identify = parsed.error.issues.some((i) => i.message === "IDENTIFY");
    return NextResponse.json(
      {
        ok: false,
        error: identify
          ? "Vnesite številko naročila ali opišite izdelke, od katerih odstopate."
          : "Preverite obvezna polja.",
        code: identify ? "IDENTIFY" : "INVALID",
      },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const limitedEmail = await enforceRateLimit(`withdrawal:email:${email}`, {
    limit: 5,
    windowMs: 24 * 60 * 60 * 1000,
    distributed: true,
  });
  if (!limitedEmail.ok) {
    return NextResponse.json(
      { ok: false, error: "Preveč poskusov za ta e-naslov. Poskusite kasneje." },
      { status: 429 }
    );
  }

  const supabase = getServiceSupabase();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Storitev trenutno ni na voljo." },
      { status: 503 }
    );
  }

  const submittedAt = new Date();
  const day = submittedAt.toISOString().slice(0, 10);
  const orderNumber = parsed.data.orderNumber?.trim() || "";
  const products = parsed.data.products?.trim() || "";
  const key = dedupeKey({
    email,
    orderNumber,
    products,
    fullName: parsed.data.fullName.trim(),
    day,
  });

  const ctxBase = {
    fullName: parsed.data.fullName.trim(),
    email,
    orderNumber: orderNumber || null,
    products: products || null,
    orderOrReceiptDate: parsed.data.orderOrReceiptDate?.trim() || null,
    message: parsed.data.message?.trim() || null,
    submittedAt: submittedAt.toISOString(),
  };

  const { data: inserted, error: insertError } = await supabase
    .from("withdrawal_notices")
    .insert({
      full_name: ctxBase.fullName,
      email,
      order_number: orderNumber || null,
      order_or_receipt_date: ctxBase.orderOrReceiptDate,
      consumer_address: null,
      products: products || null,
      message: ctxBase.message,
      status: "received",
      dedupe_key: key,
      submitted_at: ctxBase.submittedAt,
    })
    .select("id, submitted_at")
    .single();

  let noticeId: string;
  let submittedIso: string;
  let duplicate = false;

  if (insertError?.code === "23505") {
    const { data: existing } = await supabase
      .from("withdrawal_notices")
      .select("id, submitted_at")
      .eq("dedupe_key", key)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Oddaja ni uspela. Poskusite znova." },
        { status: 409 }
      );
    }
    noticeId = existing.id;
    submittedIso = existing.submitted_at;
    duplicate = true;
  } else if (insertError || !inserted) {
    // Fallback if products column not migrated yet: insert without products.
    if (insertError?.message?.includes("products")) {
      const { data: fallback, error: fallbackError } = await supabase
        .from("withdrawal_notices")
        .insert({
          full_name: ctxBase.fullName,
          email,
          order_number: orderNumber || null,
          order_or_receipt_date: ctxBase.orderOrReceiptDate,
          consumer_address: null,
          message: [products && `Izdelki: ${products}`, ctxBase.message]
            .filter(Boolean)
            .join("\n\n") || null,
          status: "received",
          dedupe_key: key,
          submitted_at: ctxBase.submittedAt,
        })
        .select("id, submitted_at")
        .single();
      if (fallbackError || !fallback) {
        console.error("withdrawal insert failed", fallbackError?.message);
        return NextResponse.json(
          { ok: false, error: "Oddaja ni uspela. Poskusite znova." },
          { status: 500 }
        );
      }
      noticeId = fallback.id;
      submittedIso = fallback.submitted_at;
    } else {
      console.error("withdrawal insert failed", insertError?.message);
      return NextResponse.json(
        { ok: false, error: "Oddaja ni uspela. Poskusite znova." },
        { status: 500 }
      );
    }
  } else {
    noticeId = inserted.id;
    submittedIso = inserted.submitted_at;
  }

  const ackCtx: WithdrawalAckContext = {
    ...ctxBase,
    submittedAt: submittedIso,
    noticeId,
  };

  const ackDedupe = `withdrawal_ack:${noticeId}`;
  const testTo = getEmailTestRecipient();
  const to = testTo || email;
  const subjectPrefix = testTo ? `[TEST → ${email}] ` : "";
  const html = buildWithdrawalAckEmailHtml(ackCtx);
  const text = buildWithdrawalAckEmailText(ackCtx);

  if (isResendConfigured()) {
    const { error: outboxError } = await supabase.from("email_outbox").insert({
      dedupe_key: ackDedupe,
      template: "withdrawal_ack",
      to_email: to,
      subject: subjectPrefix + withdrawalAckSubject(),
      payload: {
        ...ackCtx,
        intended_email: email,
        html,
        text,
        attachments: [],
      },
    });
    if (outboxError && outboxError.code !== "23505") {
      console.error("withdrawal ack outbox failed", outboxError.message);
    } else {
      await supabase
        .from("withdrawal_notices")
        .update({
          status: "acknowledged",
          ack_email_dedupe_key: ackDedupe,
          updated_at: new Date().toISOString(),
        })
        .eq("id", noticeId);
    }
  } else {
    console.warn("withdrawal ack skipped: Resend not configured");
  }

  return NextResponse.json({
    ok: true,
    noticeId,
    submittedAt: submittedIso,
    duplicate,
  });
}
