"use client";

// The page behind the organizer's private link. It hands the key in the link
// to the server, which remembers this browser as the organizer, and then
// opens the trip. The key sits after the "#", a part of an address that
// browsers never send along, so it does not end up in any server's logs.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export default function OrganizerLink({ tripId }) {
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // run once, also when React mounts twice in development
    started.current = true;
    const key = window.location.hash.slice(1);
    window.history.replaceState(null, "", window.location.pathname); // do not leave the key on screen
    (async () => {
      try {
        const response = await fetch(`/api/trips/${tripId}/organizer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: key || "missing" }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error);
        window.location.replace(`/t/${tripId}`);
      } catch (problem) {
        setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and open the link again." : problem.message);
      }
    })();
  }, [tripId]);

  return (
    <main className="organizer-open">
      <img src="/logo.png" alt="" width="48" height="48" />
      {error ? (
        <>
          <h1 className="display">That link did not open</h1>
          <p role="alert">{error}</p>
          <Link className="btn" href={`/t/${tripId}`}>Open the trip as a friend</Link>
        </>
      ) : (
        <p role="status">Opening your trip…</p>
      )}
    </main>
  );
}
