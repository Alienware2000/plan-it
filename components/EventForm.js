"use client";

// The form for adding something to the plan, or editing a stop that is on it.
//
// Adding: a custom event, a stay (hotel, Airbnb) or a flight or other travel.
// These go straight onto the calendar and the map. They are not ideas, so
// they never show up in the Activity Bank or the vote deck.
//
// Editing: the same form, filled in. For an idea the group voted on, the
// name and place stay as they are; its time, visit length, description,
// guests, link and "This is a reservation" can change.
//
//   trip    the trip (members, dates)
//   days    the plan's days, for the day menus
//   card    the stop to edit, or null to add a new one
//   start   where a new one starts: { dayIndex, startMin } (optional)
//   stays   the stays already on the trip, so another night there takes one tap
//   onSave  (body) => Promise of "" when saved, or the reason it was refused
//   onClose () => void

import { useState } from "react";
import { KIND_LABELS, isPlanOnly, spanMinutes, timeToMinutes } from "@/lib/cards";
import { BedIcon, CalendarIcon, CloseIcon, LockIcon, PlaneIcon } from "./Icons";
import { Avatar } from "./People";

const KIND_ICONS = { event: CalendarIcon, stay: BedIcon, flight: PlaneIcon };

// 810 -> "13:30", the way a time box wants it.
export function timeValue(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const dayName = (day) => day.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

export default function EventForm({ trip, days, card = null, start = null, stays = [], onSave, onClose }) {
  const editing = Boolean(card);
  // An event, stay or flight is the organizer's own, so its title, type and place can change.
  const own = !card || (isPlanOnly(card) && !card.copy_of);
  const lastDay = days.length - 1;

  const firstDay = card?.day_index ?? start?.dayIndex ?? 0;
  const firstStart = card?.start_min ?? start?.startMin ?? 12 * 60;
  const firstLength = card?.duration_min ?? 60;
  const firstEnd = firstStart + firstLength;

  const [kind, setKind] = useState(card?.kind && card.kind !== "idea" ? card.kind : "event");
  const [name, setName] = useState(card?.name || "");
  const [dayIndex, setDayIndex] = useState(firstDay);
  const [from, setFrom] = useState(timeValue(firstStart));
  const [endDay, setEndDay] = useState(Math.min(firstDay + Math.floor(firstEnd / 1440), lastDay));
  const [until, setUntil] = useState(timeValue(firstEnd));
  const [location, setLocation] = useState(card?.address || "");
  const [point, setPoint] = useState(null);   // { lat, lng, area } when the place was copied from the trip's stay
  const [guests, setGuests] = useState(Array.isArray(card?.guests) && card.guests.length > 0 ? card.guests : trip.members);
  const [notes, setNotes] = useState(card?.notes || "");
  const [link, setLink] = useState(card?.attachment_link || "");
  const [reserved, setReserved] = useState(Boolean(card?.reserved));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isStay = own && kind === "stay";
  // The trip's other stays, offered as a shortcut when adding or editing a stay.
  const knownStays = stays.filter((stay) => stay.id !== card?.id);

  function chooseKind(next) {
    setKind(next);
    if (editing) return;
    // A flight does not move, so it starts out locked. Anything else starts free.
    setReserved(next === "flight");
    if (next === "stay") {
      // With a stay already on the trip this is most likely an evening in ("Chill at the Airbnb").
      // The first stay of a trip is the booking itself: check in at 3, out at 11 the next day.
      if (knownStays.length > 0) { setFrom("20:00"); setUntil("23:00"); setEndDay(dayIndex); }
      // On the trip's last day there is no next morning to check out on, so it ends that evening.
      else if (dayIndex < lastDay) { setFrom("15:00"); setUntil("11:00"); setEndDay(dayIndex + 1); }
      else { setFrom("15:00"); setUntil("23:00"); setEndDay(dayIndex); }
    } else {
      setEndDay(dayIndex);
    }
  }

  function chooseDay(next) {
    // The end day moves along with the start day.
    setEndDay(Math.min(Math.max(endDay + (next - dayIndex), next), lastDay));
    setDayIndex(next);
  }

  // One tap: the same place as a stay already on the trip.
  function fillFromStay(stay) {
    setName(name.trim() ? name : stay.name);
    setLocation(stay.address || stay.name);
    setPoint(stay.lat != null && stay.lng != null ? { lat: stay.lat, lng: stay.lng, area: stay.area } : null);
    if (stay.attachment_link) setLink(stay.attachment_link);
  }

  function toggleGuest(person) {
    setGuests(guests.includes(person) ? guests.filter((g) => g !== person) : [...guests, person]);
  }

  async function submit(event) {
    event.preventDefault();
    const startMin = timeToMinutes(from);
    const endMin = timeToMinutes(until);
    if (own && !name.trim()) return setError("Give it a title.");
    if (startMin === null || endMin === null) return setError("Fill in the start and end times.");
    let durationMin = spanMinutes(dayIndex, startMin, isStay ? endDay : dayIndex, endMin);
    // An end time earlier than the start means it runs past midnight (a late flight).
    if (!isStay && durationMin <= 0) durationMin += 1440;
    if (durationMin <= 0) return setError("The end needs to be after the start.");
    if (guests.length === 0) return setError("Pick at least one person who is going.");

    const body = { dayIndex, startMin, durationMin, guests, notes, attachmentLink: link, reserved };
    if (own) Object.assign(body, { kind, name: name.trim(), location: location.trim() });
    // Coordinates copied from the trip's stay save a lookup, as long as the words were not changed after.
    if (own && point) Object.assign(body, { lat: point.lat, lng: point.lng, area: point.area });
    if (editing) body.cardId = card.id;

    setSaving(true);
    setError("");
    const problem = await onSave(body);
    setSaving(false);
    if (problem) setError(problem);
  }

  const title = editing ? `Edit ${card.name}` : "Add to the plan";
  const lockLabel = own && kind === "flight" ? "Locked in place" : "This is a reservation";

  return (
    <div className="stop-detail-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="stop-detail event-form" role="dialog" aria-modal="true" aria-label={title} onSubmit={submit}>
        <header className="event-head">
          <h2>{title}</h2>
          <button type="button" className="stop-detail-close" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        </header>

        {own && (
          <>
            <div className="event-kinds" role="radiogroup" aria-label="What is it?">
              {["event", "stay", "flight"].map((key) => {
                const Icon = KIND_ICONS[key];
                return (
                  <button key={key} type="button" role="radio" aria-checked={kind === key} className={kind === key ? "on" : ""} onClick={() => chooseKind(key)}>
                    <Icon size={18} /> {KIND_LABELS[key]}
                  </button>
                );
              })}
            </div>

            {isStay && knownStays.length > 0 && (
              <div className="event-prefill">
                <span>Same place as before?</span>
                {knownStays.slice(0, 2).map((stay) => (
                  <button key={stay.id} type="button" className="chip" onClick={() => fillFromStay(stay)}><BedIcon size={14} /> Use {stay.name}</button>
                ))}
              </div>
            )}

            <label className="event-field">
              <span>Title</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required
                placeholder={kind === "flight" ? "Flight to London" : kind === "stay" ? "Chill at the Airbnb" : "Dinner with Sam's cousin"} />
            </label>
          </>
        )}

        <div className={isStay ? "event-when event-when-stay" : "event-when"}>
          <label className="event-field">
            <span>{isStay ? "Check in" : "Day"}</span>
            <select value={dayIndex} onChange={(e) => chooseDay(Number(e.target.value))}>
              {days.map((day) => <option key={day.index} value={day.index}>{dayName(day)}</option>)}
            </select>
          </label>
          <label className="event-field event-time">
            <span>Starts</span>
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} step={300} required />
          </label>
          {isStay && (
            <label className="event-field">
              <span>Check out</span>
              <select value={endDay} onChange={(e) => setEndDay(Number(e.target.value))}>
                {days.filter((day) => day.index >= dayIndex).map((day) => <option key={day.index} value={day.index}>{dayName(day)}</option>)}
              </select>
            </label>
          )}
          <label className="event-field event-time">
            <span>Ends</span>
            <input type="time" value={until} onChange={(e) => setUntil(e.target.value)} step={300} required />
          </label>
        </div>

        {own && (
          <label className="event-field">
            <span>Location <em>optional</em></span>
            <input type="text" value={location} onChange={(e) => { setLocation(e.target.value); setPoint(null); }} maxLength={160}
              placeholder={kind === "flight" ? "Haneda Airport" : "A place name or address"} />
            <small>We look it up so it shows on the map.</small>
          </label>
        )}

        <div className="event-field">
          <span id="event-guests">Who is going {guests.length === trip.members.length && <em>everyone</em>}</span>
          <div className="event-guests" role="group" aria-labelledby="event-guests">
            {trip.members.map((person) => (
              <button key={person} type="button" aria-pressed={guests.includes(person)} className={guests.includes(person) ? "on" : ""} onClick={() => toggleGuest(person)}>
                <Avatar members={trip.members} name={person} size={22} /> {person}
              </button>
            ))}
          </div>
        </div>

        <label className="event-field">
          <span>Description <em>optional</em></span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={600} placeholder="Anything the group should know" />
        </label>

        <label className="event-field">
          <span>Link <em>optional</em></span>
          <input type="text" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} maxLength={400} placeholder="Ticket, booking or menu" />
        </label>

        <label className="event-lock">
          <input type="checkbox" checked={reserved} onChange={(e) => setReserved(e.target.checked)} />
          <span>
            <b><LockIcon size={14} /> {lockLabel}</b>
            <small>It stays at this time. It cannot be dragged, and remaking the plan works around it.</small>
          </span>
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="event-actions">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving}>{saving ? "Saving" : editing ? "Save" : "Add to the plan"}</button>
        </div>
      </form>
    </div>
  );
}
