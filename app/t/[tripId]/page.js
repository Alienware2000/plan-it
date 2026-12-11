// The trip page: /t/<tripId>. Anyone with the link can open it.

import TripApp from "@/components/TripApp";

export default async function TripPage({ params }) {
  const { tripId } = await params;
  // The Stripe Payment Link for "Unlock this trip". Set it in the env file;
  // without it the button is not shown.
  return <TripApp tripId={tripId} checkoutUrl={process.env.STRIPE_PAYMENT_LINK || ""} />;
}
