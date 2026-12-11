"use client";

// Swipe to vote: one card at a time. Drag right or tap the heart to like,
// drag left or tap the cross to skip.

import { useRef, useState } from "react";
import { CATEGORY_LABELS, formatDuration, usualHours } from "@/lib/cards";
import { linkSource } from "@/lib/links";
import { listNames } from "@/lib/people";
import { ClockIcon, CloseIcon, HeartIcon, PinIcon, UndoIcon } from "./Icons";
import MapThumb from "./MapThumb";
import Photo from "./Photo";
import { Avatar } from "./People";

const SWIPE_DISTANCE = 96; // how far a card must be dragged to count as a vote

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
    }, 180);
  }

  function undo() {
    if (!lastVoted) return;
    onVote(lastVoted, null);
    setLastVoted(null);
  }

  // Dragging with a finger or the mouse.
  function onPointerDown(event) {
    if (leaving || event.target.closest("a")) return;
    start.current = event.clientX;
    setHeld(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event) {
    if (start.current === null) return;
    setDrag(event.clientX - start.current);
  }
  function onPointerUp() {
    if (start.current === null) return;
    start.current = null;
    setHeld(false);
    if (drag > SWIPE_DISTANCE) vote(true);
    else if (drag < -SWIPE_DISTANCE) vote(false);
    else setDrag(0);
  }

  if (cards.length === 0) {
    return (
      <div className="deck-done">
        <h2>No ideas to vote on yet</h2>
        <p>Send the first one in the group chat and it will show up here.</p>
        <button className="btn" onClick={onDone}>Open the Activity Bank</button>
      </div>
    );
  }

  if (!card) {
    const liked = cards.filter((c) => c.likes.includes(me)).length;
    return (
      <div className="deck-done">
        <h2>You have voted on everything</h2>
        <p>You liked {liked} of {cards.length} ideas. New ideas from the chat will show up here.</p>
        <button className="btn" onClick={onDone}>See how the group voted</button>
        {lastVoted && <button className="btn-text" onClick={undo}>Undo my last vote</button>}
      </div>
    );
  }

  const offset = leaving === "like" ? 520 : leaving === "skip" ? -520 : drag;
  const leaning = offset > 30 ? "like" : offset < -30 ? "skip" : null;
  const hours = usualHours(card.hours);

  return (
    <div className="deck">
      <div className="deck-progress">
        <div className="deck-bar"><span style={{ width: `${(votedCount / cards.length) * 100}%` }} /></div>
        <span>{votedCount + 1} of {cards.length}</span>
      </div>

      <div className="deck-stack">
        {next && (
          <div className="swipe swipe-under" aria-hidden="true">
            <div className="swipe-map" />
            <div className="swipe-text"><h2>{next.name}</h2></div>
          </div>
        )}
        <article
          key={card.id}
          className={`swipe${held ? " swipe-held" : ""}`}
          style={{ transform: `translateX(${offset}px) rotate(${offset / 28}deg)`, opacity: leaving ? 0 : 1 }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div className="swipe-map">
            {card.image_url ? <Photo card={card} /> : <MapThumb lat={card.lat} lng={card.lng} />}
            <span className="tag tag-solid">{CATEGORY_LABELS[card.category] || "Other"}</span>
            {leaning && <span className={`stamp stamp-${leaning}`}>{leaning === "like" ? "Like" : "Skip"}</span>}
          </div>
          <div className="swipe-text">
            <h2>{card.name}</h2>
            {card.note && <p className="swipe-note">{card.note}</p>}
            <ul className="swipe-facts">
              {card.area && <li><PinIcon size={16} />{card.area}</li>}
              <li><ClockIcon size={16} />{formatDuration(card.duration_min)}{hours ? `, ${hours.toLowerCase().startsWith("open") || hours === "Closed" ? hours : `open ${hours}`}` : ""}</li>
              {card.budget && <li className="swipe-budget">{card.budget === "free" ? "Free" : card.budget}</li>}
            </ul>
            <div className="swipe-people">
              {card.suggested_by && (
                <span className="swipe-by">
                  <Avatar members={trip.members} name={card.suggested_by} size={22} />
                  {card.suggested_by}&rsquo;s idea
                  {card.source_link && (
                    <>, from <a href={card.source_link} target="_blank" rel="noreferrer">{linkSource(card.source_link)}</a></>
                  )}
                </span>
              )}
              {card.likes.length > 0 && <span className="swipe-liked">{listNames(card.likes)} liked this</span>}
            </div>
          </div>
        </article>
      </div>

      <div className="deck-actions">
        <button className="round" onClick={undo} disabled={!lastVoted} aria-label="Undo last vote"><UndoIcon /></button>
        <button className="round round-skip" onClick={() => vote(false)} aria-label={`Skip ${card.name}`}><CloseIcon size={26} /></button>
        <button className="round round-like" onClick={() => vote(true)} aria-label={`Like ${card.name}`}><HeartIcon size={28} filled /></button>
      </div>
    </div>
  );
}
