import { ATELIER_ADDRESS_LINE } from "@/lib/commerce/atelier";
import { isWebPushConfigured } from "@/lib/commerce/admin-push";
import { getMerchantOrderEmail } from "@/lib/commerce/merchant-order-email";
import { getFulfillmentOptions } from "@/lib/commerce/shipping";
import { isResendConfigured } from "@/lib/commerce/email";
import { isStripeConfigured, isStripeTestMode } from "@/stripe";
import { getServiceSupabase } from "@/lib/supabase/admin";
import { AdminConfigForm } from "@/components/admin/AdminConfigForm";
import { AdminOrderNotificationsPanel } from "@/components/admin/AdminOrderNotificationsPanel";
import { AdminInstallPanel } from "@/components/admin/AdminPwaRegister";

export default async function AdminSettingsPage() {
  const options = getFulfillmentOptions();
  const supabase = getServiceSupabase();

  let storeConfig: unknown = null;
  if (supabase) {
    const { data } = await supabase
      .from("store_config")
      .select("value")
      .eq("key", "fulfillment")
      .maybeSingle();
    storeConfig = data?.value ?? null;
  }

  const delivery = options.find((o) => o.id === "delivery");
  const stripeLabel = isStripeConfigured()
    ? isStripeTestMode()
      ? "Test"
      : "Live"
    : "Ni nastavljen";

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Nastavitve</h1>
          <p className="admin-lead">
            Atelier, dostava, plačila in namestitev skrbniške aplikacije.
          </p>
        </div>
      </div>

      <div className="admin-settings-stack">
        <section className="admin-section">
          <h2 className="admin-section-title">Atelier in prevzem</h2>
          <p className="admin-lead" style={{ marginBottom: "0.5rem" }}>
            {ATELIER_ADDRESS_LINE}
          </p>
          <p className="admin-muted">Strošek prevzema: 0 €</p>
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Dostava</h2>
          <p className="admin-lead" style={{ marginBottom: "1rem" }}>
            {delivery?.available
              ? `Omogočena · ${(delivery.cents / 100).toFixed(2)} €`
              : "Trenutno onemogočena."}
          </p>
          <AdminConfigForm initial={storeConfig} />
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Nastavitve plačil</h2>
          <div className="admin-status-grid" style={{ marginBottom: "1rem" }}>
            <div className="admin-status-card">
              <span>Stripe</span>
              <strong>{stripeLabel}</strong>
            </div>
            <div className="admin-status-card">
              <span>E-pošta (Resend)</span>
              <strong>{isResendConfigured() ? "Da" : "Ne"}</strong>
            </div>
            <div className="admin-status-card">
              <span>Merchant e-pošta</span>
              <strong>{getMerchantOrderEmail() ? "Da" : "Ne"}</strong>
            </div>
            <div className="admin-status-card">
              <span>Web Push</span>
              <strong>{isWebPushConfigured() ? "Da" : "Ne"}</strong>
            </div>
            <div className="admin-status-card">
              <span>Supabase</span>
              <strong>{supabase ? "Da" : "Ne"}</strong>
            </div>
          </div>
          <p className="admin-helper">
            Plačana naročila sprožijo obvestila šele po preverjenem webhooku.
            Merchant e-pošta gre na MERCHANT_ORDER_EMAIL (z EMAIL_TEST_RECIPIENT
            preusmeritvijo v testu).
          </p>
        </section>

        <section className="admin-section">
          <AdminOrderNotificationsPanel />
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Admin PWA</h2>
          <p className="admin-helper" style={{ marginBottom: "0.85rem" }}>
            Namestitev velja samo za skrbništvo. Prijava ostane obvezna.
          </p>
          <AdminInstallPanel />
        </section>
      </div>
    </div>
  );
}
