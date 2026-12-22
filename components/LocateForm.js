"use client";

// Puts a place on the map by its address. It is shown open when a place has no
// spot on the map, and behind "Change the address" when it has one.

import { useState } from "react";
import { PinIcon } from "./Icons";

//   card, tripId, me   the place, its trip, and who is typing
//   onDone             called once it is on the map, to load the trip again
//   onSkip             optional: adds a "Not now" button, for the warning in the chat
export default function LocateForm({ card, tripId, me, onDone, onSkip }) {
  const missing = card.lat == null || card.lng == null;
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch(`/api/trips/${tripId}/locate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me, cardId: card.id, address }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onDone?.();
      setOpen(false);
      setAddress("");
    } catch (problem) {
      setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and try again." : problem.message);
    }
    setSaving(false);
  }

  if (!missing && !open) return <button type="button" className="btn-text locate-open" onClick={() => setOpen(true)}><PinIcon size={14} /> Change the address</button>;
  return (
    <form className="locate" onSubmit={save}>
      <p><PinIcon size={16} /> <span>{missing ? <><b>We could not find an address for {card.name}.</b> Without one it shows on the calendar, but not on the map.</> : "Type or paste the right address. The pin moves there for everyone."}</span></p>
      <div>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street and number, city" aria-label="Address" />
        <button className="btn" disabled={saving || address.trim().length < 4}>{saving ? "Looking" : missing ? "Put it on the map" : "Save"}</button>
        {(onSkip || !missing) && <button type="button" className="btn-quiet" onClick={() => (onSkip ? onSkip() : setOpen(false))}>{onSkip ? "Not now" : "Cancel"}</button>}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </form>
  );
}
