import { AdminShippingForm } from "@/components/admin/AdminShippingForm";
import { isLiveDeliveryGateOpen } from "@/lib/commerce/shipping";
import { getServiceSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const POSTA_SI = "posta_si_domestic";

export default async function AdminShippingPage() {
  const supabase = getServiceSupabase();

  let enabled = false;
  let enabledInTest = false;
  let effectiveAt: string | null = null;

  if (supabase) {
    const { data: service } = await supabase
      .from("shipping_services")
      .select("enabled, enabled_in_test, effective_at")
      .eq("id", POSTA_SI)
      .maybeSingle();

    enabled = service?.enabled === true;
    enabledInTest = service?.enabled_in_test === true;
    effectiveAt = service?.effective_at ?? null;
  }

  return (
    <div>
      <div className="admin-page-header">
        <div className="admin-page-header-text">
          <h1 className="admin-title">Dostava</h1>
          <p className="admin-lead">
            Pošta Slovenije — fiksna tarifa 4,90 € (SI). Ročna priprava paketov,
            brez API-ja prevoznika. Vklop je ločen od cene.
          </p>
        </div>
      </div>
      <AdminShippingForm
        liveGateOpen={isLiveDeliveryGateOpen()}
        initialEnabled={enabled}
        initialEnabledInTest={enabledInTest}
        initialEffectiveAt={effectiveAt}
      />
    </div>
  );
}
