"use client";

// The full details of one idea from the Activity Bank, in a sheet: the photo,
// what and where it is, the price, how long it takes, when it is open, who
// sent it, who is into it, and your own vote (which you can change here).
// Opened by tapping any card in the bank, in "Most wanted", or in the chat.

import { useEffect } from "react";
import { CATEGORY_LABELS, formatSpan, formatTime, usualHours } from "@/lib/cards";
import { linkSource } from "@/lib/links";
import { listNames } from "@/lib/people";
import { mapsLink } from "@/lib/maps-link";
import { CloseIcon, HeartIcon, PinIcon } from "./Icons";
import LocateForm from "./LocateForm";
import { Avatar } from "./People";
import Photo from "./Photo";

const PRICE_WORDS = { free: "Free", $: "$ (cheap)", $$: "$$ (mid-range)", $$$: "$$$ (a splurge)" };

// "Friday, May 14 at 2 PM" for a stop on the plan.
function whenOnPlan(trip, card) {
  const day = new Date(`${trip.start_date}T12:00:00`);
  day.setDate(day.getDate() + (card.day_index || 0));
  const date = day.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  return card.start_min == null ? date : `${date} at ${formatTime(card.start_min)}`;
}

// onVote(card, liked): true = into it, false = pass, null = take the vote back.
// onChanged()          loads the trip again, after its spot on the map was fixed.
export default function IdeaDetails({ trip, card, me, onVote, onChanged, onClose }) {
  // Escape closes the sheet, as on any dialog.
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const liked = card.likes.includes(me);
  const passed = card.skips.includes(me);
  const waiting = trip.members.filter((name) => !card.likes.includes(name) && !card.skips.includes(name));
  const hours = usualHours(card.hours);
  const where = [CATEGORY_LABELS[card.category] || "Other", card.area].filter(Boolean).join(" in ");

  // The facts, as label and value. Ones we do not know are left out.
  const facts = [
    ["Address", card.address],
    ["Price", PRICE_WORDS[card.budget] || card.budget],
    ["Time needed", card.duration_min ? formatSpan(card.duration_min) : ""],
    ["Open", hours],
    ["On the plan", card.status === "scheduled" ? whenOnPlan(trip, card) : "Not in the plan yet"],
  ].filter(([, value]) => value);

  return (
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet idea-detail" role="dialog" aria-modal="true" aria-labelledby="idea-detail-title">
        <button className="idea-detail-close" onClick={onClose} aria-label="Close"><CloseIcon size={18} /></button>
        <div className="idea-detail-scroll">
          <Photo card={card} className="idea-detail-photo" />
          <h2 id="idea-detail-title">{card.name}</h2>
          <p className="idea-detail-where">
            {where}
            {!card.verified && ", exact address not confirmed"}
          </p>
          {card.note && <p className="idea-detail-note">{card.note}</p>}

          <dl className="idea-detail-facts">
            {facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>

          <a className="maps-link" href={mapsLink(card, trip.destination)} target="_blank" rel="noreferrer"><PinIcon size={16} /> Open in Google Maps</a>
          {me && <LocateForm card={card} tripId={trip.id} me={me} onDone={onChanged} />}

          <p className="idea-detail-by">
            {card.suggested_by && <Avatar members={trip.members} name={card.suggested_by} size={24} />}
            <span>
              Suggested by {card.suggested_by || "someone"}
              {card.source_link && (
                <>
                  {", from "}
                  <a href={card.source_link} target="_blank" rel="noreferrer">{linkSource(card.source_link)}</a>
                </>
              )}
            </span>
          </p>

          <div className="idea-detail-votes">
            <h3>How the group voted</h3>
            <p><b className="idea-detail-yes">Into it ({card.likes.length})</b> {card.likes.length > 0 ? listNames(card.likes) : "Nobody yet"}</p>
            <p><b className="idea-detail-no">Passed ({card.skips.length})</b> {card.skips.length > 0 ? listNames(card.skips) : "Nobody"}</p>
            {waiting.length > 0 && <p><b>Not voted yet ({waiting.length})</b> {listNames(waiting)}</p>}
          </div>
        </div>

        <div className="idea-detail-actions">
          <p className="idea-detail-mine" role="status">
            {liked ? "You are into this." : passed ? "You passed on this." : "You have not voted on this yet."}
            {(liked || passed) && <button className="idea-detail-undo" onClick={() => onVote(card, null)}>Take my vote back</button>}
          </p>
          <div className="idea-detail-buttons">
            <button className={passed ? "btn-quiet idea-detail-pass on" : "btn-quiet idea-detail-pass"} aria-pressed={passed} onClick={() => onVote(card, passed ? null : false)}>
              <CloseIcon size={18} /> Pass
            </button>
            <button className={liked ? "btn idea-detail-like on" : "btn-quiet idea-detail-like"} aria-pressed={liked} onClick={() => onVote(card, liked ? null : true)}>
              <HeartIcon size={18} filled={liked} /> Into it
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
