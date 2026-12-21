/**
 * Rate limiting for API routes.
 *
 * In-memory buckets are a cheap per-instance backstop.
 * Sensitive endpoints also consume an atomic Postgres bucket so limits
 * hold across Vercel instances. Public high-volume reads stay in-memory
 * only, to avoid a database write on every stock/catalog request.
 *
 * Distributed checks fail closed: a missing migration or RPC error denies
 * the sensitive request instead of silently falling back to memory.
 */
import { createHash } from "crypto";
import { getServiceSupabase } from "@/lib/supabase/admin";

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();
const MAX_MEMORY_BUCKETS = 5000;

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

export function rateLimit(
  key: string,
  opts: { limit: number; windowMs: number }
): RateLimitResult {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    if (buckets.size >= MAX_MEMORY_BUCKETS) {
      for (const [bucketKey, bucket] of buckets) {
        if (bucket.resetAt <= now) buckets.delete(bucketKey);
      }
      if (buckets.size >= MAX_MEMORY_BUCKETS) {
        const oldest = buckets.keys().next().value;
        if (oldest) buckets.delete(oldest);
      }
    }
    buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
    return { ok: true };
  }

  if (existing.count >= opts.limit) {
    return {
      ok: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { ok: true };
}

export function hashedRateLimitKey(scope: string, raw: string): string {
  const digest = createHash("sha256").update(raw).digest("hex").slice(0, 32);
  return `${scope}:${digest}`.slice(0, 80);
}

async function consumeDistributedRateLimit(
  key: string,
  opts: { limit: number; windowMs: number }
): Promise<RateLimitResult> {
  const supabase = getServiceSupabase();
  if (!supabase) {
    console.error("consume_rate_limit", "supabase_unavailable");
    return { ok: false, retryAfterSec: 15 };
  }

  const { data, error } = await supabase.rpc("consume_rate_limit", {
    p_key: hashedRateLimitKey("d", key),
    p_limit: opts.limit,
    p_window_ms: opts.windowMs,
  });

  if (error) {
    console.error("consume_rate_limit", error.message);
    return { ok: false, retryAfterSec: 15 };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") {
    console.error("consume_rate_limit", "empty_rpc_result");
    return { ok: false, retryAfterSec: 15 };
  }
  const ok = Boolean((row as { ok?: boolean }).ok);
  if (ok) return { ok: true };
  const retry = Number((row as { retry_after_sec?: number }).retry_after_sec);
  return {
    ok: false,
    retryAfterSec: Number.isFinite(retry) && retry > 0 ? retry : 1,
  };
}

/**
 * Sensitive endpoints: in-memory check first, then atomic cluster limit.
 * Distributed mode fails closed when the RPC cannot be completed.
 */
export async function enforceRateLimit(
  key: string,
  opts: { limit: number; windowMs: number; distributed?: boolean }
): Promise<RateLimitResult> {
  const memory = rateLimit(key, opts);
  if (!memory.ok) return memory;
  if (!opts.distributed) return memory;
  return consumeDistributedRateLimit(key, opts);
}
