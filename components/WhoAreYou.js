"use client";

// "Who are you?": a friend opening the trip link picks their name, or adds it
// when it is not on the list. On a locked trip the organizer's name is not
// offered: they are recognised by their browser, private link or account.

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "./People";

//   names      the names this person may pick
//   signIn     true when the organizer can sign in to be recognised
//   onPick     (name) when a name is picked
//   onAdded    (name) after a new name was added to the trip
//   onClose    keep the current name
export default function WhoAreYou({ trip, names, organizer, me, signIn, onPick, onAdded, onClose }) {
  const [adding, setAdding] = useState(names.length === 0);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const locked = !names.includes(organizer);

  async function add(event) {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const response = await fetch(`/api/trips/${trip.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onAdded(result.name);
    } catch (problem) {
      setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and try again." : problem.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="sheet-back">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="who-title">
        <h2 id="who-title">Who are you?</h2>
        <p>{names.length > 0
          ? "Pick your name so the group knows whose ideas and votes are whose. No account needed."
          : `${organizer} is planning ${trip.name}. Add your name to join in. No account needed.`}</p>
        {names.length > 0 && (
          <div className="who">
            {names.map((person) => (
              <button key={person} className={person === me ? "who-btn on" : "who-btn"} onClick={() => onPick(person)}>
                <Avatar members={trip.members} name={person} size={36} />
                <span className="who-name">{person}</span>
                {person === organizer && <small>Organizer</small>}
              </button>
            ))}
          </div>
        )}
        {adding ? (
          <form className="who-add" onSubmit={add}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={40} autoComplete="given-name" />
            <button className="btn" disabled={saving || !name.trim()}>{saving ? "Joining" : "Join"}</button>
          </form>
        ) : (
          <button className="btn-text" onClick={() => setAdding(true)}>Not on the list? Add your name</button>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {locked && (
          <p className="who-organizer">
            Are you {organizer}? {signIn
              ? <><Link href={`/signin?next=${encodeURIComponent(`/t/${trip.id}`)}`}>Sign in</Link> to run the trip on this device.</>
              : "Open your private organizer link on this device. It is on the People tab, on the device you started the trip with."}
          </p>
        )}
        {me && <button className="btn-text" onClick={onClose}>Stay as {me}</button>}
      </div>
    </div>
  );
}
