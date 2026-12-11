"use client";

// The home page's "Open the Tokyo demo trip" button.
// The first click makes this browser its own private copy of the demo (see
// /api/demo) and remembers it, so later clicks go back to the same copy.

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function DemoButton() {
  const router = useRouter();
  const [opening, setOpening] = useState(false);

  async function open() {
    const mine = localStorage.getItem("plan-it:demo");
    if (mine) return router.push(`/t/${mine}`);
    setOpening(true);
    try {
      const response = await fetch("/api/demo", { method: "POST" });
      if (!response.ok) throw new Error();
      const { tripId, me } = await response.json();
      localStorage.setItem("plan-it:demo", tripId);
      localStorage.setItem(`plan-it:${tripId}:me`, me); // the visitor is the organizer of their copy
      router.push(`/t/${tripId}`);
    } catch {
      router.push("/t/tokyo"); // the shared demo, if a copy could not be made
    }
  }

  return <button className="btn-quiet" onClick={open} disabled={opening}>{opening ? "Opening the demo" : "Open the Tokyo demo trip"}</button>;
}
