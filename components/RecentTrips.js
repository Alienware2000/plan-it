"use client";

// "Back to your trips" on the home page: the trips opened on this device.
// Without an account the trip link is the only way in, so this keeps a trip
// from being lost when the tab is closed. Shows nothing on a first visit.

import Link from "next/link";
import { useEffect, useState } from "react";
import { recentTrips } from "@/lib/recent";

export default function RecentTrips() {
  const [trips, setTrips] = useState([]);
  // (This can only be read once the page is in the browser, hence the effect.)
  useEffect(() => { setTrips(recentTrips()); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  if (trips.length === 0) return null;
  return (
    <nav className="recent" aria-label="Trips opened on this device">
      <span>Back to</span>
      {trips.map((trip) => <Link key={trip.id} href={`/t/${trip.id}`}>{trip.name}</Link>)}
    </nav>
  );
}
