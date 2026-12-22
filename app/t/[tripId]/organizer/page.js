// The organizer's private link: /t/<tripId>/organizer#<key>

import OrganizerLink from "@/components/OrganizerLink";

export const metadata = { title: "Open your trip", robots: { index: false } };

export default async function OrganizerPage({ params }) {
  const { tripId } = await params;
  return <OrganizerLink tripId={tripId} />;
}
