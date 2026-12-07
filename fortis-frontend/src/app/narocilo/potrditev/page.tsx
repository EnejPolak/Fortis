import type { Metadata } from "next";
import { OrderConfirmation } from "@/components/orders/OrderConfirmation";

export const metadata: Metadata = {
  title: "Potrditev naročila",
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<{ order?: string; token?: string; session_id?: string }>;
};

export default async function OrderConfirmationPage({ searchParams }: Props) {
  const params = await searchParams;
  const orderNumber = params.order?.trim();
  // session_id identifies the Stripe return. It is not payment proof.

  return (
    <main className="order-confirm-page">
      <div className="order-confirm-shell">
        {!orderNumber ? (
          <div className="order-confirm-missing">
            <h1 className="order-confirm-heading">Potrditev naročila</h1>
            <p className="order-confirm-body" role="alert">
              Manjka številka naročila.
            </p>
          </div>
        ) : (
          <OrderConfirmation orderNumber={orderNumber} token={params.token} />
        )}
      </div>
    </main>
  );
}
