import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { AccountSecurityForm } from "@/components/account/AccountSecurityForm";
import { createServerSupabase } from "@/lib/supabase/server";

export default async function SecurityPage() {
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

  const identities = user.identities ?? [];
  const hasPasswordProvider = identities.some(
    (identity) => identity.provider === "email"
  );

  return (
    <>
      <AccountPageHeader
        title="Varnost"
        description="Poskrbi za varen dostop do svojega računa."
      />
      <AccountSecurityForm
        email={user.email ?? ""}
        hasPasswordProvider={hasPasswordProvider}
      />
    </>
  );
}
