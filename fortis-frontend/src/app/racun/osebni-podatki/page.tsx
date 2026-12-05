import { AccountPageHeader } from "@/components/account/AccountPageHeader";
import { ProfileForm } from "@/components/account/ProfileForm";
import { createServerSupabase } from "@/lib/supabase/server";

export default async function ProfilePage() {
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

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name, phone")
    .eq("id", user.id)
    .maybeSingle();

  return (
    <>
      <AccountPageHeader
        title="Osebni podatki"
        description="Uredi podatke za svoj naslednji nakup."
      />
      {error ? (
        <p className="shop-banner shop-banner--error" role="alert">
          Profila trenutno ni mogoče naložiti.
        </p>
      ) : (
        <div className="account-form-wrap">
          <ProfileForm
            email={user.email ?? ""}
            fullName={profile?.full_name ?? ""}
            phone={profile?.phone ?? ""}
          />
        </div>
      )}
    </>
  );
}
