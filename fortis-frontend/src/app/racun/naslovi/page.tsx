import { AddressesManager } from "@/components/account/AddressesManager";
import { createServerSupabase } from "@/lib/supabase/server";

export default async function AddressesPage() {
  const supabase = await createServerSupabase();
  if (!supabase) {
    return (
      <p className="shop-banner shop-banner--error" role="alert">
        Račun ni na voljo.
      </p>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: addresses, error } = await supabase
    .from("customer_addresses")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <>
        <header className="account-page-header">
          <div className="account-page-header-text">
            <h1 className="account-page-title">Naslovi</h1>
            <p className="account-page-desc">
              Shrani naslov za prihodnje nakupe.
            </p>
          </div>
        </header>
        <p className="shop-banner shop-banner--error" role="alert">
          Naslovov trenutno ni mogoče naložiti.
        </p>
      </>
    );
  }

  return <AddressesManager initial={addresses ?? []} />;
}
