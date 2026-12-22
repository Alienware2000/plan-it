"use client";

// On the organizer's People tab: the private link that makes another device
// the organizer too. Anyone who has it can change the plan, so it is copied
// on its own and never shown next to the link for friends.

import { useState } from "react";
import { copyText } from "@/lib/copy";
import { CheckIcon, LinkIcon } from "./Icons";

// `ownsTrip` is true when the trip is saved to the account signed in here.
export default function OrganizerDevices({ tripId, ownsTrip }) {
  const [state, setState] = useState(""); // "", "busy", "copied", "ask" (sure about a new link?) or "fresh"
  const [error, setError] = useState("");

  async function copy(fresh) {
    setError("");
    setState("busy");
    try {
      const response = await fetch(`/api/trips/${tripId}/organizer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fresh ? { fresh: true } : { link: true }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const copied = await copyText(`${window.location.origin}/t/${tripId}/organizer#${result.key}`, "Copy your private link:");
      setState(fresh ? "fresh" : copied ? "copied" : "");
    } catch (problem) {
      setError(problem.message || "That did not work. Try again.");
      setState("");
    }
  }

  return (
    <section className="people-section" aria-labelledby="people-devices-title">
      <h2 id="people-devices-title" className="title">Your organizer link</h2>
      <p className="people-devices">
        {ownsTrip
          ? "You run this trip on any device you sign in on. This private link does the same without signing in."
          : "Only this device can change the plan. To run the trip on another phone or laptop, open this private link there."}{" "}
        Keep it to yourself: anyone who has it can change everything.
      </p>
      <div className="people-devices-row">
        <button className="btn-quiet" onClick={() => copy(false)} disabled={state === "busy"}>
          {state === "copied" ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
          {state === "copied" ? "Copied" : "Copy my private link"}
        </button>
        {state === "ask" ? (
          <button className="btn-text" onClick={() => copy(true)}>Yes, switch the old link off</button>
        ) : (
          <button className="btn-text" onClick={() => setState("ask")} disabled={state === "busy"}>Shared it by mistake?</button>
        )}
      </div>
      {state === "ask" && <p className="people-devices" role="status">You get a new link, and the old one stops working everywhere it was opened.</p>}
      {state === "fresh" && <p className="people-devices" role="status">Done. Your new link is copied and the old one no longer works.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
