/**
 * Flat-rate Pošta SI shipping quote tests (mocked Supabase).
 * Run: npx tsx src/lib/commerce/shipping.test.ts
 */

import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getPickupOption,
  POSTA_SI_DOMESTIC_FLAT_CENTS,
  quoteDeliveryShipping,
  resolveCheckoutFulfillment,
} from "@/lib/commerce/shipping";

type TableResult = { data: unknown; error: null | { message: string } };

function mockSupabase(tables: Record<string, TableResult>): SupabaseClient {
  const builder = (table: string) => {
    const result = tables[table] ?? { data: null, error: null };
    const api: Record<string, unknown> = {
      select: () => api,
      eq: () => api,
      in: () => api,
      order: () => api,
      maybeSingle: async () => {
        if (Array.isArray(result.data)) {
          return { data: result.data[0] ?? null, error: result.error };
        }
        return result;
      },
      then: (
        resolve: (value: TableResult) => void,
        reject?: (reason: unknown) => void
      ) => Promise.resolve(result).then(resolve, reject),
    };
    return api;
  };

  return {
    from: (table: string) => builder(table),
  } as unknown as SupabaseClient;
}

function baseTables(overrides: Record<string, TableResult> = {}) {
  return {
    shipping_services: {
      data: {
        id: "posta_si_domestic",
        label: "Pošta Slovenije",
        description: "Dostava na naslov po Sloveniji",
        country_code: "SI",
        enabled: false,
        enabled_in_test: true,
        effective_at: null,
      },
      error: null,
    },
    ...overrides,
  };
}

async function run() {
  process.env.STRIPE_SECRET_KEY = "sk_test_shipping_unit";
  delete process.env.SHIPPING_DELIVERY_ENABLED;

  const pickup = getPickupOption();
  assert.equal(pickup.cents, 0);
  assert.equal(pickup.available, true);
  assert.match(pickup.description, /Poljanska/);

  {
    const quote = await quoteDeliveryShipping(
      mockSupabase(baseTables()),
      [{ variantId: "v1", quantity: 1 }],
      "SI"
    );
    assert.equal(quote.ok, true);
    if (quote.ok) {
      assert.equal(quote.cents, POSTA_SI_DOMESTIC_FLAT_CENTS);
      assert.equal(quote.label, "Pošta Slovenije");
      assert.equal(quote.weightGrams, null);
    }
  }

  {
    const quote = await quoteDeliveryShipping(
      mockSupabase(baseTables()),
      [
        { variantId: "v1", quantity: 3 },
        { variantId: "v2", quantity: 2 },
      ],
      "SI"
    );
    assert.equal(quote.ok, true);
    if (quote.ok) {
      assert.equal(quote.cents, POSTA_SI_DOMESTIC_FLAT_CENTS);
    }
  }

  {
    const quote = await quoteDeliveryShipping(
      mockSupabase(baseTables()),
      [{ variantId: "v1", quantity: 1 }],
      "DE"
    );
    assert.equal(quote.ok, false);
    if (!quote.ok) assert.equal(quote.code, "UNSUPPORTED_COUNTRY");
  }

  {
    const quote = await quoteDeliveryShipping(
      mockSupabase(
        baseTables({
          shipping_services: {
            data: {
              id: "posta_si_domestic",
              label: "Pošta Slovenije",
              description: "",
              country_code: "SI",
              enabled: false,
              enabled_in_test: false,
              effective_at: null,
            },
            error: null,
          },
        })
      ),
      [{ variantId: "v1", quantity: 1 }],
      "SI"
    );
    assert.equal(quote.ok, false);
    if (!quote.ok) assert.equal(quote.code, "DISABLED");
  }

  {
    const resolved = await resolveCheckoutFulfillment(
      mockSupabase(baseTables()),
      "pickup",
      [{ variantId: "v1", quantity: 1 }],
      "SI"
    );
    assert.equal(resolved.ok, true);
    if (resolved.ok) {
      assert.equal(resolved.shippingCents, 0);
      assert.equal(resolved.snapshot, null);
    }
  }

  {
    const resolved = await resolveCheckoutFulfillment(
      mockSupabase(baseTables()),
      "delivery",
      [{ variantId: "v1", quantity: 1 }],
      "SI"
    );
    assert.equal(resolved.ok, true);
    if (resolved.ok) {
      assert.equal(resolved.shippingCents, POSTA_SI_DOMESTIC_FLAT_CENTS);
      assert.equal(resolved.snapshot?.cents, POSTA_SI_DOMESTIC_FLAT_CENTS);
    }
  }

  // Client-tamper stand-in: server never reads a client shipping amount.
  {
    const resolved = await resolveCheckoutFulfillment(
      mockSupabase(baseTables()),
      "delivery",
      [{ variantId: "v1", quantity: 1 }],
      "SI"
    );
    assert.equal(resolved.ok, true);
    if (resolved.ok) assert.notEqual(resolved.shippingCents, 1);
  }

  console.log("shipping.test.ts: ok");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
