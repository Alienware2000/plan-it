// The trip page: /t/<tripId>. Anyone with the link can open it.

import TripApp from "@/components/TripApp";

export default async function TripPage({ params }) {
  const { tripId } = await params;
  return <TripApp tripId={tripId} />;
}
