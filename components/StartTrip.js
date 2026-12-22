"use client";

// The panel on the home page that starts a trip. Two ways in:
//   1. Import the WhatsApp group chat (the main one)
//   2. Start an empty trip
// Both end on the "Your trip is ready" screen with the link to send round.

import Link from "next/link";
import { useState } from "react";
import { groupNameFromFile, parseWhatsApp } from "@/lib/whatsapp";
import { ExportSteps, ImportRun, MOST, readExportFile } from "./ChatImport";
import CreateTripForm from "./CreateTripForm";
import TripLink from "./TripLink";

// The creator is the organizer: this browser remembers who they are,
// so the trip never asks them "Who are you?".
function rememberMe(tripId, name) {
  localStorage.setItem(`plan-it:${tripId}:me`, name);
}

export default function StartTrip() {
  const [step, setStep] = useState("import"); // import, details, reading, empty, ready
  const [chat, setChat] = useState(null);     // { messages, members, groupName }
  const [trip, setTrip] = useState(null);
  const [form, setForm] = useState({ destination: "", startDate: "", endDate: "", me: "" });
  const [guessing, setGuessing] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function pickFile(file) {
    if (!file) return;
    setError("");
    let parsed;
    try {
      parsed = parseWhatsApp(await readExportFile(file));
    } catch (problem) {
      return setError(problem.message || "That file could not be opened.");
    }
    if (parsed.messages.length === 0) {
      return setError("No messages found in that file. Choose the .txt or .zip that WhatsApp's Export chat made.");
    }
    setChat({ ...parsed, groupName: groupNameFromFile(file.name) });
    setStep("details");

    // Pre-fill where and when from what the chat says. The form works without it.
    setGuessing(true);
    try {
      const sample = [...parsed.messages.slice(0, 60), ...parsed.messages.slice(60).slice(-40)].map((m) => `${m.sender}: ${m.text}`).join("\n");
      const response = await fetch("/api/import/guess", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sample }) });
      const guess = await response.json();
      setForm((now) => ({
        ...now,
        destination: now.destination || guess.destination || "",
        startDate: now.startDate || guess.startDate || "",
        endDate: now.endDate || guess.endDate || "",
      }));
    } catch {
      // nothing to pre-fill
    }
    setGuessing(false);
  }

  async function createFromChat(event) {
    event.preventDefault();
    if (!form.me) return setError("Tap your own name so the trip knows you are the organizer.");
    setError("");
    setSaving(true);
    try {
      const city = form.destination.split(",")[0].trim();
      const response = await fetch("/api/trips", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: chat.groupName || `Trip to ${city}`,
          destination: form.destination,
          startDate: form.startDate,
          endDate: form.endDate,
          members: [form.me, ...chat.members.filter((name) => name !== form.me)],
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      rememberMe(result.trip.id, form.me);
      setTrip(result.trip);
      setStep("reading");
    } catch (problem) {
      setError(problem.message || "The trip could not be created. Try again.");
    }
    setSaving(false);
  }

  if (step === "ready") {
    return (
      <div className="start">
        <h2>Your trip is ready</h2>
        <p className="start-lead">{trip.name}</p>
        <TripLink tripId={trip.id} />
        <Link className="btn btn-big" href={`/t/${trip.id}`}>Go to my trip</Link>
      </div>
    );
  }

  if (step === "reading") {
    return (
      <div className="start">
        <h2>Reading your group chat</h2>
        <p className="start-lead">Each place your friends named becomes a card under their name.</p>
        <ImportRun tripId={trip.id} messages={chat.messages.slice(-MOST)} total={chat.messages.length} doneLabel="Continue" onDone={() => setStep("ready")} />
      </div>
    );
  }

  if (step === "details") {
    const set = (changes) => setForm({ ...form, ...changes });
    return (
      <div className="start">
        <h2>{chat.groupName || "Your group chat"}</h2>
        <p className="start-lead">{chat.messages.length} messages from {chat.members.length} {chat.members.length === 1 ? "person" : "people"}. Where and when is the trip?</p>
        <form className="create" onSubmit={createFromChat}>
          <label>
            Where to
            <input value={form.destination} onChange={(e) => set({ destination: e.target.value })} placeholder={guessing ? "Looking in the chat…" : "Lisbon, Portugal"} required />
          </label>
          <div className="create-dates">
            <label>
              From
              <input type="date" value={form.startDate} onChange={(e) => set({ startDate: e.target.value })} required />
            </label>
            <label>
              To
              <input type="date" value={form.endDate} min={form.startDate} onChange={(e) => set({ endDate: e.target.value })} required />
            </label>
          </div>
          <div className="pick-me">
            <span>Which one is you?</span>
            <div>
              {chat.members.slice(0, 12).map((name) => (
                <button type="button" key={name} className={name === form.me ? "on" : ""} aria-pressed={name === form.me} onClick={() => set({ me: name })}>{name}</button>
              ))}
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn btn-big" disabled={saving}>{saving ? "Creating the trip" : "Read the chat"}</button>
          <button type="button" className="btn-text" onClick={() => { setStep("import"); setError(""); }}>Choose another file</button>
        </form>
      </div>
    );
  }

  if (step === "empty") {
    return (
      <div className="start">
        <h2>Start an empty trip</h2>
        <CreateTripForm onCreated={(created, me) => { rememberMe(created.id, me); setTrip(created); setStep("ready"); }} />
        <button type="button" className="btn-text" onClick={() => setStep("import")}>Import a WhatsApp chat instead</button>
      </div>
    );
  }

  return (
    <div className="start">
      <h2>Import your WhatsApp group chat</h2>
      <p className="start-lead">PLAN-IT reads the chat and turns every place your friends named into a card.</p>
      <ExportSteps />
      <label className="btn btn-big file-btn">
        Choose the exported file
        <input type="file" accept=".txt,.zip,text/plain,application/zip" onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ""; }} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="start-or"><span>or</span></p>
      <button type="button" className="btn-quiet btn-big" onClick={() => { setStep("empty"); setError(""); }}>Start an empty trip</button>
    </div>
  );
}
