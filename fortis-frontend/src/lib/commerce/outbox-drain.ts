import { after } from "next/server";
import { processPushOutbox } from "@/lib/commerce/admin-push";
import { processEmailOutbox } from "@/lib/commerce/email";
import { getServiceSupabase } from "@/lib/supabase/admin";

export type OutboxDrainLimits = {
  emailLimit?: number;
  pushLimit?: number;
};

/**
 * Drain email + push outboxes inside the current serverless invocation using
 * Next.js `after()` (platform keeps the isolate alive until the work finishes
 * or the function time budget ends). Not fire-and-forget `void` / unawaited
 * promises that die when the HTTP response is sent.
 *
 * Call only after durable enqueue succeeds. Cron remains the retry/recovery path.
 */
export function scheduleCommerceOutboxDrain(limits: OutboxDrainLimits = {}): void {
  const emailLimit = limits.emailLimit ?? 8;
  const pushLimit = limits.pushLimit ?? 20;

  after(async () => {
    const supabase = getServiceSupabase();
    if (!supabase) {
      console.error("outbox drain: supabase unavailable");
      return;
    }
    const started = Date.now();
    try {
      const email = await processEmailOutbox(supabase, emailLimit);
      const push = await processPushOutbox(supabase, pushLimit);
      console.info("outbox drain after()", {
        ms: Date.now() - started,
        email,
        push,
      });
    } catch (error) {
      console.error(
        "outbox drain after() failed",
        error instanceof Error ? error.message : "unknown"
      );
    }
  });
}
