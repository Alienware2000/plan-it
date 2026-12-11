"use client";

// Swipe to vote: one card at a time, led by the place's photo. Drag right or
// press "Into it" to like, drag left or press "Pass" to skip.

import { useRef, useState } from "react";
import { CATEGORY_LABELS, formatDuration, usualHours } from "@/lib/cards";
import { linkSource } from "@/lib/links";
import { listNames } from "@/lib/people";
import { CloseIcon, HeartIcon } from "./Icons";
import Photo from "./Photo";
import { Avatar } from "./People";

const SWIPE_SHARE = 0.3;   // a card dragged past this share of its width counts as a vote
const FLICK_SPEED = 0.6;   // so does a fast flick, in pixels per millisecond
const MAX_TILT = 12;       // degrees

export default function VoteDeck({ trip, cards, me, onVote, onDone }) {
  const [drag, setDrag] = useState(0);
  const [leaving, setLeaving] = useState(null); // "like" or "skip" while the card flies off
  const [lastVoted, setLastVoted] = useState(null);
  const [held, setHeld] = useState(false);
  const start = useRef(null);

  const waiting = cards.filter((card) => !card.likes.includes(me) && !card.skips.includes(me));
  const card = waiting[0];
  const next = waiting[1];
  const votedCount = cards.length - waiting.length;

  function vote(liked) {
    if (!card || leaving) return;
    setLeaving(liked ? "like" : "skip");
    setTimeout(() => {
      onVote(card, liked);
      setLastVoted(card);
      setLeaving(null);
      setDrag(0);
    }, 200);
  }

  function undo() {
    if (!lastVoted) return;
    onVote(lastVoted, null);
    setLastVoted(null);
  }

  // Dragging with a finger or the mouse.
  function onPointerDown(event) {
    if (leaving || event.target.closest("a")) return;
    start.current = { x: event.clientX, time: event.timeStamp, width: event.currentTarget.offsetWidth };
    setHeld(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if (start.current === null) return;
    setDrag(event.clientX - start.current.x);
  }
  function onPointerUp(event) {
    if (start.current === null) return;
    const { time, width } = start.current;
    start.current = null;
    setHeld(false);
    // Far enough, or a quick flick, is a vote. Anything else springs back.
    const speed = Math.abs(drag) / Math.max(event.timeStamp - time, 1);
    const decided = Math.abs(drag) > width * SWIPE_SHARE || (Math.abs(drag) > 24 && speed > FLICK_SPEED);
    if (decided) vote(drag > 0);
    else setDrag(0);
  }

  if (cards.length === 0) {
    return (
      <div className="deck-done">
        <h2>Nothing to vote on yet</h2>
        <p>Send the first idea in the group chat and it will show up here.</p>
        <button className="btn" onClick={onDone}>Open the Activity Bank</button>
      </div>
    );
  }

  if (!card) {
    const liked = cards.filter((c) => c.likes.includes(me)).length;
    return (
      <div className="deck-done">
        <h2>That is everything</h2>
        <p>You liked {liked} of {cards.length} ideas. New ideas from the chat will show up here.</p>
        <button className="btn" onClick={onDone}>See how the group voted</button>
        {lastVoted && <button className="btn-text" onClick={undo}>Undo my last vote</button>}
      </div>
    );
  }

  const offset = leaving === "like" ? 520 : leaving === "skip" ? -520 : drag;
  const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, offset / 24));
  const leaning = offset > 30 ? "like" : offset < -30 ? "skip" : null;
  const hours = usualHours(card.hours);
  const where = [CATEGORY_LABELS[card.category] || "Other", card.area].filter(Boolean).join(", ");
  const chips = [card.budget === "free" ? "Free" : card.budget, formatDuration(card.duration_min)].filter(Boolean);

  return (
    <div className="deck">
      <div className="deck-progress">
        <div className="deck-bar"><span style={{ width: `${(votedCount / cards.length) * 100}%` }} /></div>
        <span>{votedCount + 1} of {cards.length}</span>
      </div>

      <div className="deck-stack">
        {next && (
          <div className="swipe swipe-under" aria-hidden="true">
            <div className="swipe-photo"><Photo card={next} /></div>
          </div>
        )}
        <article
          key={card.id}
          className={`swipe${held ? " swipe-held" : ""}`}
          style={{ transform: `translateX(${offset}px) rotate(${tilt}deg)`, opacity: leaving ? 0 : 1 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className={card.image_url ? "swipe-photo" : "swipe-photo swipe-photo-none"}>
            <Photo card={card} />
            <div className="swipe-name">
              <h2>{card.name}</h2>
              <p>{where}</p>
            </div>
            {leaning && <span className={`stamp stamp-${leaning}`}>{leaning === "like" ? "Into it" : "Pass"}</span>}
          </div>
          <div className="swipe-text">
            {card.note && <p className="swipe-note">{card.note}</p>}
            <ul className="swipe-facts">
              {chips.map((chip) => <li key={chip}>{chip}</li>)}
            </ul>
            {hours && <p className="swipe-hours">{hours.toLowerCase().startsWith("open") || hours === "Closed" ? hours : `Open ${hours}`}</p>}
            <div className="swipe-people">
              {card.suggested_by && (
                <span className="swipe-by">
                  <Avatar members={trip.members} name={card.suggested_by} size={24} />
                  <span>
                    from {card.suggested_by}
                    {card.source_link && (
                      <>, <a href={card.source_link} target="_blank" rel="noreferrer">{linkSource(card.source_link)}</a></>
                    )}
                  </span>
                </span>
              )}
              {card.likes.length > 0 && <span>{listNames(card.likes)} liked this</span>}
            </div>
          </div>
        </article>
      </div>

      <div className="deck-actions">
        <button className="btn-quiet" onClick={() => vote(false)} aria-label={`Pass on ${card.name}`}><CloseIcon size={20} /> Pass</button>
        <button className="btn" onClick={() => vote(true)} aria-label={`Into ${card.name}`}><HeartIcon size={20} filled /> Into it</button>
        <button className="btn-text deck-undo" onClick={undo} disabled={!lastVoted}>Undo last vote</button>
      </div>
    </div>
  );
}
