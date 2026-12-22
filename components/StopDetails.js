"use client";

// The details card for one stop, like the one Google Calendar opens when you
// tap an event. It opens from a calendar block, a stop in the list, a pin's
// row, or a dashed "ghost" block (a suggestion).
//
// Everyone sees: the photo, name, day and time, address, price, how long,
// who suggested it, the description, the link, who is going, and "Enjoyed?".
//
// The organizer also gets: Move (day, time, visit length), Edit (opens the
// full form), Duplicate (the same place again on another day), Lock or unlock
// a reservation, and Remove. A member's Move becomes a suggestion instead.
//
//   card         the stop
//   trip, days   the trip and its days
//   me           who is looking (empty on the read-only share page)
//   canEdit      true for the organizer
//   conflicts    the plan's warnings (lib/itinerary.js findConflicts)
//   suggestions  the open suggestions about this stop that this person may see
//   plan         what can be done, each a function returning a Promise of ""
//                or the reason it was refused (missing ones are not offered):
//                refresh (loads the trip again), going (I am or am not going), place, duplicate, remove, edit, feedback, suggestAt, approve, decline
//   onEdit       opens the full edit form
//   onClose      closes the card

import { useState } from "react";
import {
  CATEGORY_LABELS, FEEDBACK_ANSWERS, FEEDBACK_LABELS, KIND_LABELS, cardEnd, feedbackTally, formatHours, formatSpan,
  formatTime, guestsOf, isPlanOnly, organizerOf, timeToMinutes,
} from "@/lib/cards";
import { dayColor } from "@/lib/itinerary";
import { mapsLink } from "@/lib/maps-link";
import { listNames } from "@/lib/people";
import { timeValue } from "./EventForm";
import { BedIcon, CalendarIcon, ClockIcon, CloseIcon, CopyIcon, EditIcon, LinkIcon, LockIcon, PeopleIcon, PinIcon, PlaneIcon, TagIcon, TrashIcon, UnlockIcon } from "./Icons";
import LocateForm from "./LocateForm";
import { Avatar } from "./People";
import { useEscape } from "@/lib/use-escape";

const LENGTHS = [15, 30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300, 360, 420, 480];

const longDay = (day) => day.date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const shortDay = (day) => day.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

// The small picture that says what kind of stop this is.
export function KindIcon({ card, size = 14 }) {
  if (card.kind === "stay") return <BedIcon size={size} />;
  if (card.kind === "flight") return <PlaneIcon size={size} />;
  if (card.kind === "event") return <CalendarIcon size={size} />;
  return null;
}

// "example.com" from a link, to show instead of the whole address.
function hostOf(link) {
  try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return "Open the link"; }
}

// Day, start time and (optionally) visit length, with one button. Used for
// Move, Duplicate, "Add to the plan" and a member's suggestion.
function WhenForm({ days, card, withLength, timeOptional, label, busyLabel, onSubmit, onCancel }) {
  const [dayIndex, setDayIndex] = useState(card.status === "scheduled" ? card.day_index : 0);
  const [from, setFrom] = useState(timeValue(card.status === "scheduled" ? card.start_min : 10 * 60));
  const [minutes, setMinutes] = useState(card.duration_min);
  const [setTime, setSetTime] = useState(!timeOptional);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lengths = LENGTHS.includes(card.duration_min) ? LENGTHS : [...LENGTHS, card.duration_min].sort((a, b) => a - b);

  async function submit(event) {
    event.preventDefault();
    const startMin = timeToMinutes(from);
    if (setTime && startMin === null) return setError("Pick a start time.");
    setBusy(true);
    setError("");
    const problem = await onSubmit({ dayIndex, startMin: setTime ? startMin : null, durationMin: minutes });
    setBusy(false);
    if (problem) setError(problem);
  }

  return (
    <form className="stop-detail-when" onSubmit={submit}>
      <label>
        <span>Day</span>
        <select value={dayIndex} onChange={(e) => setDayIndex(Number(e.target.value))}>
          {days.map((day) => <option key={day.index} value={day.index}>{longDay(day)}</option>)}
        </select>
      </label>
      {timeOptional && (
        <label className="stop-detail-check">
          <input type="checkbox" checked={setTime} onChange={(e) => setSetTime(e.target.checked)} /> Suggest a time too
        </label>
      )}
      {setTime && (
        <label>
          <span>Starts</span>
          <input type="time" value={from} step={300} onChange={(e) => setFrom(e.target.value)} required />
        </label>
      )}
      {withLength && (
        <label>
          <span>How long</span>
          <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
            {lengths.map((length) => <option key={length} value={length}>{formatSpan(length)}</option>)}
          </select>
        </label>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="stop-detail-when-actions">
        <button type="button" className="btn-quiet" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn" disabled={busy}>{busy ? busyLabel : label}</button>
      </div>
    </form>
  );
}

export default function StopDetails({ card, trip, days, me, canEdit, conflicts = [], suggestions = [], plan = {}, onEdit, onClose }) {
  useEscape(onClose);
  const maps = mapsLink(card, trip.destination);
  const [mode, setMode] = useState(null);   // null, "move", "duplicate", "suggest" or "remove"
  const [busy, setBusy] = useState("");     // the button that is working right now
  const [error, setError] = useState("");

  const organizer = organizerOf(trip);
  const planned = card.status === "scheduled";
  const day = planned ? days[card.day_index] : null;
  const end = planned ? cardEnd(card) : null;
  // A stay runs over nights. An event or flight that only runs past midnight
  // (11 PM to 1 AM) is still one evening, not "1 night".
  const overNights = planned && end.dayIndex > card.day_index && (card.kind === "stay" || card.duration_min >= 1440);
  const guests = guestsOf(card, trip);
  const goingToo = guests.includes(me);
  const mine = card.feedback?.[me] || null;
  const tally = feedbackTally(card.feedback);
  const myConflicts = conflicts.filter((conflict) => conflict.ids.includes(card.id));
  const locked = Boolean(card.reserved);
  const weekday = day ? day.date.getUTCDay() : null;
  const hours = weekday !== null ? formatHours(card.hours, weekday) : "";

  // Runs one of the plan's actions, showing the reason here if it is refused.
  async function run(key, action, closeAfter = false) {
    setBusy(key);
    setError("");
    const problem = await action();
    setBusy("");
    if (problem) return setError(problem);
    if (closeAfter) onClose(); else setMode(null);
  }

  let when = "Not in the plan yet";
  if (planned && overNights) {
    const nights = end.dayIndex - card.day_index;
    when = `${shortDay(day)}, ${formatTime(card.start_min)} to ${shortDay(days[Math.min(end.dayIndex, days.length - 1)])}, ${formatTime(end.minute)} (${nights} ${nights === 1 ? "night" : "nights"})`;
  } else if (planned) {
    when = `${longDay(day)}, ${formatTime(card.start_min)} to ${formatTime(end.minute)}`;
  }

  const kindLabel = isPlanOnly(card) ? (card.copy_of ? "Second visit" : KIND_LABELS[card.kind] || "Event") : CATEGORY_LABELS[card.category] || "Idea";
  const removeLabel = isPlanOnly(card) ? "Delete" : "Remove from plan";

  return (
    <div className="stop-detail-back" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <article className="stop-detail" role="dialog" aria-modal="true" aria-label={card.name} style={{ "--day": planned ? dayColor(card.day_index) : "var(--ink-3)" }}>
        <button type="button" className="stop-detail-close stop-detail-close-float" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        {card.image_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img className="stop-detail-photo" src={card.image_url} alt={card.name} />
          : <div className="stop-detail-photo stop-detail-nophoto"><KindIcon card={card} size={32} /></div>}

        <div className="stop-detail-body">
          <p className="stop-detail-kind">
            <i className="day-dot" /> {kindLabel}
            {locked && <span className="lock-tag"><LockIcon size={12} /> {card.kind === "flight" ? "Locked" : "Reservation"}</span>}
          </p>
          <h2>{card.name}</h2>
          <p className="stop-detail-time"><ClockIcon size={16} /> <b>{when}{planned && !overNights && <span> · {formatSpan(card.duration_min)}</span>}</b></p>
          {locked && planned && (
            <p className="lock-note">
              <LockIcon size={14} /> {card.kind === "flight" ? "Locked in place." : `Reserved for ${formatTime(card.start_min)} to ${formatTime(card.start_min + card.duration_min)}.`}
              {canEdit ? " It cannot be dragged, and remaking the plan works around it. Unlock it here to move it." : ` This time is fixed, so there is nothing to suggest. Only ${organizer} can unlock it.`}
            </p>
          )}
          {myConflicts.map((conflict) => <p key={conflict.ids.join()} className="lock-warning" role="alert">{conflict.text}</p>)}

          {/* A suggestion about this stop: the organizer decides, the member can take it back. */}
          {suggestions.map((s) => (
            <div key={s.id} className="ghost-ask">
              <p><b>{s.member === me ? "You" : s.member} suggested:</b> {s.text}.{s.member === me && !canEdit ? ` Waiting for ${organizer}.` : ""}</p>
              <div>
                {canEdit && plan.approve && <button className="btn" disabled={busy !== ""} onClick={() => run(`approve-${s.id}`, () => plan.approve(s), true)}>{busy === `approve-${s.id}` ? "Approving" : "Approve"}</button>}
                {plan.decline && <button className="btn-quiet" disabled={busy !== ""} onClick={() => run(`decline-${s.id}`, () => plan.decline(s), suggestions.length === 1)}>{canEdit ? "Decline" : "Withdraw"}</button>}
              </div>
            </div>
          ))}

          <dl className="stop-detail-facts">
            {card.flight?.from && <div><dt><PlaneIcon size={16} /><span>From</span></dt><dd>From {card.flight.from.name}{card.flight.from.code && ` (${card.flight.from.code})`}</dd></div>}
            {card.flight?.to && <div><dt><PinIcon size={16} /><span>To</span></dt><dd>To {card.flight.to.name}{card.flight.to.code && ` (${card.flight.to.code})`}</dd></div>}
            {!card.flight && card.address && <div><dt><PinIcon size={16} /><span>Address</span></dt><dd>{card.address}</dd></div>}
            {(card.budget || hours) && (
              <div>
                <dt>{card.budget ? <TagIcon size={16} /> : <ClockIcon size={16} />}<span>Price and hours</span></dt>
                <dd>{[card.budget && (card.budget === "free" ? "Free" : `Price ${card.budget}`), hours && (hours === "Closed" ? "Closed that day" : `Open ${hours}`)].filter(Boolean).join(" · ")}</dd>
              </div>
            )}
            <div>
              <dt><PeopleIcon size={16} /><span>Who is going</span></dt>
              <dd className="stop-detail-guests">
                <span>{guests.map((person) => <Avatar key={person} members={trip.members} name={person} size={24} />)}</span>
                {guests.length === trip.members.length ? "Everyone" : listNames(guests)}
                {planned && me && plan.going && (
                  <button type="button" className="btn-text going" disabled={busy !== ""} onClick={() => run("going", () => plan.going(card, !goingToo), goingToo && !canEdit)}>
                    {goingToo ? "I am not going" : "I am going"}
                  </button>
                )}
              </dd>
            </div>
            {card.attachment_link && (
              <div>
                <dt><LinkIcon size={16} /><span>Link</span></dt>
                <dd><a href={card.attachment_link} target="_blank" rel="noreferrer">{hostOf(card.attachment_link)}</a></dd>
              </div>
            )}
          </dl>

          {maps && <a className="maps-link" href={maps} target="_blank" rel="noreferrer"><PinIcon size={16} /> Open in Google Maps</a>}
          {/* A flight has no single spot. Everything else belongs on the map. */}
          {plan.refresh && card.kind !== "flight" && (canEdit || !isPlanOnly(card)) && (
            <LocateForm card={card} tripId={trip.id} me={me} onDone={plan.refresh} />
          )}

          {card.notes && <p className="stop-detail-notes">{card.notes}</p>}
          {card.note && <p className="stop-detail-why">{card.note}</p>}
          {card.suggested_by && (
            <p className="stop-detail-from">
              <Avatar members={trip.members} name={card.suggested_by} size={22} />
              {isPlanOnly(card) && !card.copy_of ? "Added by" : "Suggested by"} {card.suggested_by}
              {!isPlanOnly(card) && card.likes && <span> · {card.likes.length} {card.likes.length === 1 ? "like" : "likes"}</span>}
            </p>
          )}

          {/* What the organizer can do. */}
          {canEdit && mode === null && (
            <div className="stop-detail-actions" role="group" aria-label="Change this stop">
              {/* A stay over nights has a check in and a check out day, so its Move is the full form. */}
              {plan.place && <button onClick={() => (overNights && onEdit ? onEdit() : setMode("move"))}><ClockIcon size={18} /> {planned ? "Move" : "Add to the plan"}</button>}
              {onEdit && planned && <button onClick={onEdit}><EditIcon size={18} /> Edit</button>}
              {plan.duplicate && planned && card.kind !== "flight" && <button onClick={() => setMode("duplicate")}><CopyIcon size={18} /> Duplicate</button>}
              {plan.edit && planned && (
                <button disabled={busy !== ""} onClick={() => run("lock", () => plan.edit({ cardId: card.id, reserved: !locked }))}>
                  {locked ? <><UnlockIcon size={18} /> Unlock</> : <><LockIcon size={18} /> {card.kind === "flight" ? "Lock" : "Reserve"}</>}
                </button>
              )}
              {plan.remove && planned && <button className="stop-detail-danger" aria-label={removeLabel} onClick={() => setMode("remove")}><TrashIcon size={18} /> {isPlanOnly(card) ? "Delete" : "Remove"}</button>}
            </div>
          )}
          {/* What a member can do: suggest, and the organizer decides. */}
          {/* (Not for a reservation or a locked flight: its time is fixed, and the note above says so.) */}
          {!canEdit && me && plan.suggestAt && mode === null && !(planned && locked) && (
            <div className="stop-detail-actions" role="group" aria-label="Suggest a change">
              <button onClick={() => setMode("suggest")}><ClockIcon size={18} /> {planned ? "Suggest a move" : "Suggest adding it"}</button>
              {planned && (
                <button disabled={busy !== ""} onClick={() => run("out", () => plan.suggestAt(card.id, null, null), true)}><TrashIcon size={18} /> Suggest taking it out</button>
              )}
            </div>
          )}

          {mode === "move" && (
            <section className="stop-detail-panel" aria-label="Move this stop">
              <h3>{planned ? "Move it" : "Add it to the plan"}</h3>
              {locked && <p className="stop-detail-hint">This is a reservation. Saving here changes the reserved time.</p>}
              <WhenForm days={days} card={card} withLength label={planned ? "Save" : "Add"} busyLabel="Saving"
                onCancel={() => setMode(null)}
                onSubmit={(place) => plan.place(card.id, place).then((problem) => { if (!problem) setMode(null); return problem; })} />
            </section>
          )}
          {mode === "duplicate" && (
            <section className="stop-detail-panel" aria-label="Duplicate this stop">
              <h3>Go again</h3>
              <p className="stop-detail-hint">Adds {card.name} to the plan a second time. The copy is its own stop: it is not a new idea to vote on.</p>
              <WhenForm days={days} card={card} label="Add the copy" busyLabel="Adding"
                onCancel={() => setMode(null)}
                onSubmit={(place) => plan.duplicate(card.id, place.dayIndex, place.startMin).then((problem) => { if (!problem) onClose(); return problem; })} />
            </section>
          )}
          {mode === "suggest" && (
            <section className="stop-detail-panel" aria-label="Suggest a change">
              <h3>Suggest a day</h3>
              <p className="stop-detail-hint">{organizer} gets your suggestion on the calendar and approves or declines it.</p>
              <WhenForm days={days} card={card} timeOptional label="Send suggestion" busyLabel="Sending"
                onCancel={() => setMode(null)}
                onSubmit={(place) => plan.suggestAt(card.id, place.dayIndex, place.startMin).then((problem) => { if (!problem) onClose(); return problem; })} />
            </section>
          )}
          {mode === "remove" && (
            <section className="stop-detail-panel" aria-label={removeLabel}>
              <h3>{isPlanOnly(card) ? `Delete ${card.name}?` : `Take ${card.name} out of the plan?`}</h3>
              <p className="stop-detail-hint">
                {isPlanOnly(card) ? "It comes off the calendar and the map for everyone." : "It goes back to \"Not in the plan\". The votes on it are kept."}
              </p>
              <div className="stop-detail-when-actions">
                <button className="btn-quiet" onClick={() => setMode(null)}>Keep it</button>
                <button className="btn stop-detail-confirm" disabled={busy !== ""} onClick={() => run("remove", () => plan.remove(card), true)}>{busy === "remove" ? "Removing" : removeLabel}</button>
              </div>
            </section>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}

          {/* "Enjoyed?" sits where Google Calendar has "Going?". */}
          {me && plan.feedback && planned && (
            <footer className="stop-detail-enjoyed">
              <span id="enjoyed-label">Enjoyed?</span>
              <div role="group" aria-labelledby="enjoyed-label">
                {FEEDBACK_ANSWERS.map((answer) => (
                  <button key={answer} type="button" aria-pressed={mine === answer} className={mine === answer ? "on" : ""}
                    onClick={() => plan.feedback(card.id, mine === answer ? null : answer)}>
                    {FEEDBACK_LABELS[answer]}
                  </button>
                ))}
              </div>
              {canEdit && (
                tally.total === 0
                  ? <p>No answers yet. Everyone on the trip can answer here.</p>
                  : (
                    <p>
                      {FEEDBACK_ANSWERS.filter((answer) => tally[answer] > 0).map((answer) => (
                        `${FEEDBACK_LABELS[answer]}: ${listNames(Object.keys(card.feedback).filter((person) => card.feedback[person] === answer))}`
                      )).join(" · ")}
                    </p>
                  )
              )}
            </footer>
          )}
        </div>
      </article>
    </div>
  );
}
