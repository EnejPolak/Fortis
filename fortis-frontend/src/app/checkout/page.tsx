import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { isStripeTestMode, stripeCheckoutCredentials } from "@/stripe";

type Props = {
  searchParams: Promise<{ cancelled?: string }>;
};

export const dynamic = "force-dynamic";

export default async function CheckoutPage({ searchParams }: Props) {
  const params = await searchParams;
  const stripe = stripeCheckoutCredentials();

  return (
    <CheckoutForm
      cancelled={params.cancelled === "1"}
      stripeReady={stripe.configured}
      testMode={isStripeTestMode()}
    />
  );
}
