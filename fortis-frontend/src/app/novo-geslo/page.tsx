import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Novo geslo",
  robots: { index: false, follow: false },
};

export default function NewPasswordPage() {
  return (
    <main className="shop-page">
      <Suspense fallback={<p className="shop-lead">Nalagam…</p>}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
