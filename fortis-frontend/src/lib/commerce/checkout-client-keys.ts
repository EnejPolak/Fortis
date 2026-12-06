/** sessionStorage key for Elements checkout idempotency (browser-owned). */
export const CHECKOUT_IDEMPOTENCY_STORAGE_KEY = "fortis.checkoutIdempotency";

/** sessionStorage key for orderNumber + guestToken after session create. */
export const CHECKOUT_ACCESS_STORAGE_KEY = "fortis.checkoutAccess";

/** Request header: prove browser owns an open checkout hold for stock credits. */
export const CHECKOUT_IDEMPOTENCY_HEADER = "x-fortis-checkout-key";
