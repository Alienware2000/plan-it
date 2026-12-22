"use client";

// The form on the home page that starts a new trip.

import { useState } from "react";
import { datesProblem } from "@/lib/trip-dates";
import { CloseIcon } from "./Icons";
import TripDates from "./TripDates";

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
    // "Sam" and "sam" are one person.
    const all = [...members, ...names];
    const next = all.filter((name, i) => all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === i);
    setMembers(next);
    setPerson("");
    return next;
  }

  async function submit(event) {
    event.preventDefault();
    const everyone = addPerson();
    const wrong = datesProblem(startDate, endDate) || (everyone.length === 0 ? "Add your name first, then your friends." : everyone.length > 20 ? "A trip can have up to 20 people." : "");
    if (wrong) return setError(wrong);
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
      <TripDates startDate={startDate} endDate={endDate} onChange={(dates) => { setStartDate(dates.startDate); setEndDate(dates.endDate); setError(""); }} />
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
