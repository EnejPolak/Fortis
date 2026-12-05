/**
 * Customer-facing order status for /racun.
 * Combines payment + fulfillment into one accurate label.
 * Never invents progress for unpaid/cancelled orders.
 */

export type CustomerOrderStatusTone =
  | "neutral"
  | "positive"
  | "warning"
  | "negative";

export type CustomerOrderStatus = {
  key: string;
  label: string;
  tone: CustomerOrderStatusTone;
};

/**
 * Payment statuses visible in the customer account order history.
 * Authoritative `orders.payment_status` only — not fulfillment.
 * Refunds stay visible after a successful payment; unpaid attempts do not.
 */
export const CUSTOMER_ACCOUNT_PAYMENT_STATUSES = [
  "paid",
  "refunded",
  "partially_refunded",
] as const;

export type CustomerAccountPaymentStatus =
  (typeof CUSTOMER_ACCOUNT_PAYMENT_STATUSES)[number];

export function isCustomerAccountVisiblePaymentStatus(
  paymentStatus: string | null | undefined
): boolean {
  const payment = (paymentStatus ?? "").toLowerCase();
  return (CUSTOMER_ACCOUNT_PAYMENT_STATUSES as readonly string[]).includes(
    payment
  );
}

export function customerOrderStatus(input: {
  paymentStatus: string | null | undefined;
  fulfillmentStatus: string | null | undefined;
  fulfillment?: string | null;
}): CustomerOrderStatus {
  const payment = (input.paymentStatus ?? "").toLowerCase();
  const fulfillment = (input.fulfillmentStatus ?? "").toLowerCase();
  const method = (input.fulfillment ?? "").toLowerCase();

  if (payment === "cancelled") {
    return { key: "cancelled", label: "Preklicano", tone: "negative" };
  }
  if (payment === "failed") {
    return {
      key: "payment_failed",
      label: "Plačilo ni uspelo",
      tone: "negative",
    };
  }
  if (payment === "pending") {
    return {
      key: "awaiting_payment",
      label: "Čaka na plačilo",
      tone: "warning",
    };
  }

  // Refund fields are not stored today — keep a neutral path if they appear later.
  if (payment === "refunded") {
    return { key: "refunded", label: "Povrnjeno", tone: "neutral" };
  }
  if (payment === "partially_refunded") {
    return {
      key: "partially_refunded",
      label: "Delno povrnjeno",
      tone: "neutral",
    };
  }

  if (payment !== "paid") {
    return { key: "unknown", label: "Stanje naročila", tone: "neutral" };
  }

  if (fulfillment === "cancelled") {
    return { key: "cancelled", label: "Preklicano", tone: "negative" };
  }
  if (fulfillment === "ready") {
    return {
      key: "ready",
      label: "Pripravljeno za prevzem",
      tone: "positive",
    };
  }
  if (fulfillment === "shipped") {
    return { key: "shipped", label: "Odposlano", tone: "positive" };
  }
  if (fulfillment === "delivered") {
    return {
      key: "delivered",
      label: method === "delivery" ? "Dostavljeno" : "Prevzeto",
      tone: "positive",
    };
  }
  if (fulfillment === "unfulfilled" || !fulfillment) {
    return { key: "preparing", label: "V pripravi", tone: "positive" };
  }

  return { key: "paid", label: "Plačano", tone: "positive" };
}
