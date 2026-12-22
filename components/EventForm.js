"use client";

// The form for adding something to the plan, or editing a stop that is on it.
//
// Adding: a custom event, a stay (hotel, Airbnb) or a flight or other travel.
// These go straight onto the calendar and the map. They are not ideas, so
// they never show up in the Activity Bank or the vote deck.
//
// Editing: the same form, filled in. For an idea the group voted on, the
// name stays as it is; its time, visit length, address, description, guests,
// link and "This is a reservation" can change.
//
// A flight or train has two places, where it leaves and where it arrives. A
// flight number fills them in (the times are typed from the ticket).
//
//   trip    the trip (members, dates)
//   days    the plan's days, for the day menus
//   card    the stop to edit, or null to add a new one
//   start   where a new one starts: { dayIndex, startMin } (optional)
//   stays   the stays already on the trip, so another night there takes one tap
//   onSave  (body) => Promise of "" when saved, or the reason it was refused
//   onClose () => void

import { useRef, useState } from "react";
import { KIND_LABELS, isPlanOnly, spanMinutes, timeToMinutes } from "@/lib/cards";
import { BedIcon, CalendarIcon, CloseIcon, LockIcon, PlaneIcon } from "./Icons";
import { Avatar } from "./People";
import { useEscape } from "@/lib/use-escape";

const KIND_ICONS = { event: CalendarIcon, stay: BedIcon, flight: PlaneIcon };

// 810 -> "13:30", the way a time box wants it.
export function timeValue(minutes) {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

const dayName = (day) => day.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

// "BA117 London to New York"
const flightTitle = ({ number, from, to }) => `${number} ${from.city || from.code} to ${to.city || to.code}`;

export default function EventForm({ trip, days, card = null, start = null, stays = [], onSave, onClose }) {
  const editing = Boolean(card);
  // An event, stay or flight is the organizer's own, so its title, type and place can change.
  const own = !card || (isPlanOnly(card) && !card.copy_of);
  const lastDay = days.length - 1;

  const firstDay = card?.day_index ?? start?.dayIndex ?? 0;
  const firstStart = card?.start_min ?? start?.startMin ?? 12 * 60;
  const firstLength = card?.duration_min ?? 60;
  const firstEnd = firstStart + firstLength;

  useEscape(onClose);
  const [kind, setKind] = useState(card?.kind && card.kind !== "idea" ? card.kind : "event");
  const [name, setName] = useState(card?.name || "");
  const [dayIndex, setDayIndex] = useState(firstDay);
  const [from, setFrom] = useState(timeValue(firstStart));
  const [endDay, setEndDay] = useState(Math.min(firstDay + Math.floor(firstEnd / 1440), lastDay));
  const [until, setUntil] = useState(timeValue(firstEnd));
  const [location, setLocation] = useState(card?.address || "");
  const [point, setPoint] = useState(null);   // { lat, lng, area } when the place was copied from the trip's stay
  // The two ends of a flight or train: { name, code, city, lat, lng }, or just { name } when typed.
  // An older flight has no ends saved, but its title often says them: "LGA to YYZ".
  const titleEnds = card?.kind === "flight" && !card.flight ? /^(?:flight )?(.+?) to (.+)$/i.exec(card.name) : null;
  const [leaves, setLeaves] = useState(card?.flight?.from || { name: titleEnds?.[1] || (card?.kind === "flight" && card.address) || "" });
  const [lands, setLands] = useState(card?.flight?.to || { name: titleEnds?.[2] || "" });
  const [number, setNumber] = useState(card?.flight?.number || "");
  const [airline, setAirline] = useState(card?.flight?.airline || "");
  const [finding, setFinding] = useState(false);
  const [choices, setChoices] = useState([]); // the flights a number may be, when there are several
  const [found, setFound] = useState("");     // what the flight number turned out to be, or why not
  const [guests, setGuests] = useState(Array.isArray(card?.guests) && card.guests.length > 0 ? card.guests : trip.members);
  const [notes, setNotes] = useState(card?.notes || "");
  const [link, setLink] = useState(card?.attachment_link || "");
  const [reserved, setReserved] = useState(Boolean(card?.reserved));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const asked = useRef(card?.flight?.number || "");      // the flight number that was looked up last
  const autoName = useRef(card?.flight?.from && card.flight.to ? flightTitle(card.flight) : "");   // the title the flight number wrote, so a second one may replace it
  const isStay = own && kind === "stay";
  const isFlight = own && kind === "flight";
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

  // Another number is another flight, so the airports and title the last one filled in go.
  function changeNumber(typed) {
    setNumber(typed);
    setChoices([]);
    if (name && name === autoName.current) setName("");
    if (leaves.code) setLeaves({ name: "" });
    if (lands.code) setLands({ name: "" });
  }

  // Puts a flight in the form, and answers its title.
  function pickFlight(flight) {
    setNumber(flight.number);
    asked.current = flight.number;
    setAirline(flight.airline);
    setLeaves(flight.from);
    setLands(flight.to);
    setChoices([]);
    setError("");
    let title = name.trim();
    if (!title || name === autoName.current) {
      title = flightTitle(flight);
      autoName.current = title;
      setName(title);
    }
    setFound(`${flight.from.code} to ${flight.to.code}. Check it against your ticket, you can change it below. Then add the times.`);
    return title;
  }

  // Fills in both airports from the flight number, and answers { flight, title } or { problem }.
  async function findFlight() {
    if (!number.trim()) {
      setFound("Type the flight number first, like BA117.");
      return { problem: "Type the flight number first, like BA117." };
    }
    asked.current = number;
    setChoices([]);
    setFinding(true);
    setFound("");
    try {
      const response = await fetch(`/api/trips/${trip.id}/flight?number=${encodeURIComponent(number.trim())}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (result.flights.length > 1) {
        setChoices(result.flights);
        setFound("");
        return { problem: "Pick your flight from the list, or fill in From and To yourself." };
      }
      return { flight: result.flight, title: pickFlight(result.flight) };
    } catch (problem) {
      const words = problem.message === "Failed to fetch" ? "No connection. Check the internet and try again." : problem.message;
      setFound(words);
      return { problem: words };
    } finally {
      setFinding(false);
    }
  }

  // A short stay is an evening in; a prolonged one checks out the next morning (or later).
  function chooseStay(prolonged) {
    setFrom(prolonged ? "15:00" : "20:00");
    setUntil(prolonged ? "11:00" : "23:00");
    setEndDay(prolonged ? Math.min(dayIndex + 1, lastDay) : dayIndex);
  }

  function toggleGuest(person) {
    setGuests(guests.includes(person) ? guests.filter((g) => g !== person) : [...guests, person]);
  }

  async function submit(event) {
    event.preventDefault();
    const startMin = timeToMinutes(from);
    const endMin = timeToMinutes(until);
    // Only the flight number was typed: look it up now, so the code alone is enough.
    let flight = { number, airline, from: leaves, to: lands };
    let title = name.trim();
    if (isFlight && number.trim() && !leaves.name.trim() && !lands.name.trim()) {
      const answer = await findFlight();
      if (answer.problem) return setError(answer.problem);
      flight = answer.flight;
      title = answer.title;
    }
    if (own && !title) return setError("Give it a title.");
    if (startMin === null || endMin === null) return setError("Fill in the start and end times.");
    let durationMin = spanMinutes(dayIndex, startMin, isStay ? endDay : dayIndex, endMin);
    // An end time earlier than the start means it runs past midnight (a late flight).
    if (!isStay && durationMin <= 0) durationMin += 1440;
    if (durationMin <= 0) return setError("The end needs to be after the start.");
    if (guests.length === 0) return setError("Pick at least one person who is going.");

    const body = { dayIndex, startMin, durationMin, guests, notes, attachmentLink: link, reserved };
    if (own) Object.assign(body, { kind, name: title, location: location.trim() });
    // Coordinates copied from the trip's stay save a lookup, as long as the words were not changed after.
    if (own && point) Object.assign(body, { lat: point.lat, lng: point.lng, area: point.area });
    if (isFlight) {
      delete body.location;
      body.flight = flight;
    }
    // An idea keeps its name, but its address can be put right.
    if (editing && !isPlanOnly(card) && location.trim() !== (card.address || "")) body.location = location.trim();
    if (editing) body.cardId = card.id;

    setSaving(true);
    setError("");
    const problem = await onSave(body);
    setSaving(false);
    if (problem) setError(problem);
  }

  const heading = editing ? `Edit ${card.name}` : "Add to the plan";
  const lockLabel = own && kind === "flight" ? "Locked in place" : "This is a reservation";

  return (
    <div className="stop-detail-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <form className="stop-detail event-form" role="dialog" aria-modal="true" aria-label={heading} onSubmit={submit}>
        <header className="event-head">
          <h2>{heading}</h2>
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

            {isStay && lastDay > 0 && (
              <div className="event-prefill" role="group" aria-label="How long?">
                <button type="button" className={endDay === dayIndex ? "chip on" : "chip"} aria-pressed={endDay === dayIndex} onClick={() => chooseStay(false)}>Short stay</button>
                <button type="button" className={endDay > dayIndex ? "chip on" : "chip"} aria-pressed={endDay > dayIndex} disabled={dayIndex === lastDay} onClick={() => chooseStay(true)}>Prolonged stay</button>
              </div>
            )}

            {isStay && knownStays.length > 0 && (
              <div className="event-prefill">
                <span>Same place as before?</span>
                {knownStays.slice(0, 2).map((stay) => (
                  <button key={stay.id} type="button" className="chip" onClick={() => fillFromStay(stay)}><BedIcon size={14} /> Use {stay.name}</button>
                ))}
              </div>
            )}

            {isFlight && (
              <div className="event-flight">
                <label className="event-field">
                  <span>Flight number <em>if you have it</em></span>
                  <input type="text" value={number} onChange={(e) => changeNumber(e.target.value)} maxLength={10} placeholder="BA117" autoCapitalize="characters" autoCorrect="off"
                    onBlur={() => { if (number.trim().length > 2 && number !== asked.current) findFlight(); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); findFlight(); } }} />
                </label>
                <button type="button" className="btn-quiet" onClick={findFlight} disabled={finding}>{finding ? "Looking" : "Fill in the airports"}</button>
                {found && <small role="status">{found}</small>}
                {choices.length > 0 && (
                  <div className="flight-choices" role="group" aria-label="Which flight is yours?">
                    <b>Which one is yours?</b>
                    {choices.map((flight) => (
                      <button key={flight.from.code + flight.to.code} type="button" onClick={() => pickFlight(flight)}>
                        <PlaneIcon size={16} /> <span><b>{flight.from.code} to {flight.to.code}</b> {flight.from.city} to {flight.to.city}</span>
                      </button>
                    ))}
                    <small>None of these? Fill in From and To below.</small>
                  </div>
                )}
              </div>
            )}

            <label className="event-field">
              <span>Title</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required={!(isFlight && number.trim())}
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

        {isFlight && (
          <div className="event-ends">
            {[["From", leaves, setLeaves, "LGA, or Euston station"], ["To", lands, setLands, "YYZ, or Gare du Nord"]].map(([label, place, setPlace, hint]) => (
              <label key={label} className="event-field">
                <span>{label}</span>
                <input type="text" value={place.name} onChange={(e) => setPlace({ name: e.target.value })} maxLength={120} placeholder={hint} />
              </label>
            ))}
            <small>Both ends show on the map, joined by one block on the calendar. Use the local time at each end.</small>
          </div>
        )}

        {!isFlight && (own || !isPlanOnly(card)) && (
          <label className="event-field">
            <span>{own ? "Location" : "Address"} <em>optional</em></span>
            <input type="text" value={location} onChange={(e) => { setLocation(e.target.value); setPoint(null); }} maxLength={160}
              placeholder="Street and number, or a place name" />
            <small>{own ? "We look it up so it shows on the map. Without one it is only on the calendar." : "Wrong place? Type or paste the right address and the pin moves there."}</small>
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
