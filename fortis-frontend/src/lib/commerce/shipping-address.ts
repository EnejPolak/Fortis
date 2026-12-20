/**
 * Snapshot of checkout delivery data stored on `orders.shipping_address`.
 * Checkout writes camelCase JSON; this helper reads that snapshot only.
 */

export type OrderShippingAddress = {
  fullName: string;
  line1: string;
  line2: string;
  postalCode: string;
  city: string;
  country: string;
  phone: string;
};

const COUNTRY_LABELS: Record<string, string> = {
  SI: "Slovenija",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function readString(record: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** Parse the JSONB snapshot saved on the order. Ignores live profile addresses. */
export function parseOrderShippingAddress(
  value: unknown
): OrderShippingAddress | null {
  const record = asRecord(value);
  if (!record) return null;

  const parsed: OrderShippingAddress = {
    fullName: readString(record, "fullName", "full_name"),
    line1: readString(record, "line1"),
    line2: readString(record, "line2"),
    postalCode: readString(record, "postalCode", "postal_code"),
    city: readString(record, "city"),
    country: readString(record, "country"),
    phone: readString(record, "phone"),
  };

  const hasAnyField = Object.values(parsed).some(Boolean);
  return hasAnyField ? parsed : null;
}

export function isCompleteOrderShippingAddress(
  address: OrderShippingAddress | null
): boolean {
  if (!address) return false;
  return Boolean(address.line1 && address.postalCode && address.city);
}

export function formatCountryLabel(country: string): string {
  const code = country.trim().toUpperCase();
  if (!code) return "";
  return COUNTRY_LABELS[code] ?? country.trim();
}

export function formatPostalCity(
  postalCode: string,
  city: string
): string {
  return [postalCode.trim(), city.trim()].filter(Boolean).join(" ");
}

export function formatOrderShippingAddressForCopy(
  address: OrderShippingAddress,
  fallbacks?: { fullName?: string | null; phone?: string | null }
): string {
  const fullName = address.fullName || fallbacks?.fullName?.trim() || "";
  const phone = address.phone || fallbacks?.phone?.trim() || "";
  const lines = [
    fullName,
    address.line1,
    address.line2,
    formatPostalCity(address.postalCode, address.city),
    formatCountryLabel(address.country),
    phone,
  ].filter(Boolean);
  return lines.join("\n");
}
