import type { Metadata } from "next";
import { AccountShell } from "@/components/account/AccountShell";
import { createServerSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Račun",
  robots: { index: false, follow: false },
};

export default async function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabase();
  let fullName: string | null = null;
  let email: string | null = null;

  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    email = user?.email ?? null;
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      const metaName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null;
      fullName = profile?.full_name?.trim() || metaName?.trim() || null;
    }
  }

  return (
    <main className="account-page">
      <div className="account-container">
        <AccountShell fullName={fullName} email={email}>
          {children}
        </AccountShell>
      </div>
    </main>
  );
}
