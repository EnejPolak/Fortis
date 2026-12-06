/**
 * Admin order-management lists show only orders that collected payment.
 * Unpaid checkout attempts stay in the DB for webhooks/reservations/audit
 * but are excluded from the normal admin UI.
 *
 * Visibility prefers `paid_at` (set by Stripe webhook on successful charge).
 * Status names `paid` / `refunded` / `partially_refunded` cover edge rows
 * where `paid_at` might be missing.
 *
 * Excludes: pending, processing, failed, cancelled-before-payment (no paid_at).
 */

export const ADMIN_MANAGED_PAYMENT_STATUSES = [
  "paid",
  "refunded",
  "partially_refunded",
] as const;

export type AdminManagedPaymentStatus =
  (typeof ADMIN_MANAGED_PAYMENT_STATUSES)[number];

/** PostgREST `or` filter when no text search is applied. */
export const ADMIN_PAID_ORDERS_OR_FILTER = [
  "paid_at.not.is.null",
  `payment_status.in.(${ADMIN_MANAGED_PAYMENT_STATUSES.join(",")})`,
].join(",");

export function isAdminManagedPaymentStatus(
  paymentStatus: string | null | undefined
): boolean {
  const payment = (paymentStatus ?? "").toLowerCase();
  return (ADMIN_MANAGED_PAYMENT_STATUSES as readonly string[]).includes(payment);
}

/**
 * True when the order belongs in admin order-management lists.
 * Prefer `paid_at` (payment history) over status name alone.
 */
export function isAdminManagedOrder(input: {
  paymentStatus?: string | null;
  paidAt?: string | null;
}): boolean {
  if (input.paidAt) return true;
  return isAdminManagedPaymentStatus(input.paymentStatus);
}

type PaidFilterQuery = {
  or: (filters: string) => PaidFilterQuery;
  not: (column: string, operator: string, value: null) => PaidFilterQuery;
};

export type AdminPaidOrdersFilterOptions = {
  /** When set, uses paid_at + text search (avoids overwriting a second `.or`). */
  search?: string | null;
};

function sanitizeOrderSearch(raw: string): string {
  return raw.replace(/[%_,]/g, "").trim();
}

/**
 * Apply paid-only filter on a Supabase orders query **before** order/limit/range.
 * Call this first, then fulfillment chips / pagination.
 */
export function applyAdminPaidOrdersFilter<Q extends PaidFilterQuery>(
  query: Q,
  options?: AdminPaidOrdersFilterOptions
): Q {
  const search = options?.search ? sanitizeOrderSearch(options.search) : "";
  if (!search) {
    return query.or(ADMIN_PAID_ORDERS_OR_FILTER) as Q;
  }
  // `.not` ANDs with a single search `.or` — two `.or` calls would overwrite.
  return query
    .not("paid_at", "is", null)
    .or(
      `order_number.ilike.%${search}%,email.ilike.%${search}%,full_name.ilike.%${search}%`
    ) as Q;
}
