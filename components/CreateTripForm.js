"use client";

// The form on the home page that starts a new trip.

import { useState } from "react";
import { CloseIcon } from "./Icons";

// onCreated(trip, me) is called with the new trip and the organizer's name
// (the first name in "Who is going").
export default function CreateTripForm({ onCreated }) {
  const [name, setName] = useState("");
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [members, setMembers] = useState([]);
  const [person, setPerson] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function addPerson() {
    const names = person.split(",").map((n) => n.trim()).filter(Boolean);
    if (names.length === 0) return members;
    const next = [...new Set([...members, ...names])];
    setMembers(next);
    setPerson("");
    return next;
  }

  async function submit(event) {
    event.preventDefault();
    const everyone = addPerson();
    setError("");
    setSaving(true);
    try {
      const response = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, destination, startDate, endDate, members: everyone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onCreated(result.trip, result.trip.members[0]);
    } catch (problem) {
      setError(problem.message || "The trip could not be created. Try again.");
      setSaving(false);
    }
  }

  return (
    <form className="create" onSubmit={submit}>
      <label>
        Trip name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Lisbon in June" required />
      </label>
      <label>
        Where to
        <input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Lisbon, Portugal" required />
      </label>
      <div className="create-dates">
        <label>
          From
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </label>
        <label>
          To
          <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} required />
        </label>
      </div>
      <label>
        Who is going
        <div className="people-input">
          {members.map((member) => (
            <span key={member} className="person">
              {member}
              <button type="button" onClick={() => setMembers(members.filter((m) => m !== member))} aria-label={`Remove ${member}`}>
                <CloseIcon size={12} />
              </button>
            </span>
          ))}
          <input
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addPerson();
              }
            }}
            placeholder={members.length === 0 ? "Your name first, then your friends" : "Add another name"}
          />
        </div>
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn btn-big" disabled={saving}>{saving ? "Creating the trip" : "Create trip"}</button>
    </form>
  );
}
