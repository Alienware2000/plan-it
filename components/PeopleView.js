"use client";

// The organizer's People view. For every member of the trip it shows where
// they stand: have they opened the link and picked their name, how many ideas
// they have voted on, have they seen the plan, have they read the chat. Anyone
// who is behind can be reminded: PLAN-IT writes the words and the organizer sends
// them where the group already talks (see lib/reminders.js).
// Under that: how the group voted, and the "Enjoyed?" answers once there are any.
//
// It is built from what the trip page already loads (see /api/trips/:tripId):
//   ideas     the idea cards, with likes and skips
//   allCards  every card, for the "Enjoyed?" answers on stops
//   activity  what each member has done (see lib/people.js)
//   you       { account, ownsTrip, isOrganizer }: who is looking (see /api/trips/:tripId)

import Link from "next/link";
import { useState } from "react";
import { FEEDBACK_ANSWERS, FEEDBACK_LABELS, feedbackTally, organizerOf } from "@/lib/cards";
import { listNames, memberProgress } from "@/lib/people";
import { groupReminder, reminderFor, sendReminder } from "@/lib/reminders";
import { timeAgo } from "@/lib/trip-dates";
import { BellIcon, CheckIcon } from "./Icons";
import { Avatar, firstLetter } from "./People";
import OrganizerDevices from "./OrganizerDevices";
import TripLink from "./TripLink";

// One "done or not" fact about a member, as a small labelled mark.
function Mark({ done, children }) {
  return (
    <li className={done ? "people-mark people-mark-done" : "people-mark"}>
      {done ? <CheckIcon size={14} /> : <i aria-hidden="true" />}
      {children}
    </li>
  );
}

export default function PeopleView({ trip, ideas, allCards, messages, activity, me, you, onClaimed, onOpenIdea }) {
  const [sent, setSent] = useState({});         // the last reminder: { who, how: "shared" or "copied" }
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const organizer = organizerOf(trip);
  const link = typeof window === "undefined" ? `/t/${trip.id}` : `${window.location.origin}/t/${trip.id}`;

  // Whoever is looking at this page has joined: they are here right now,
  // even if their first check-in has not come back from the server yet.
  const rows = trip.members.map((name) => {
    const progress = memberProgress(name, { trip, ideas, messages, activity });
    return { name, progress: name === me ? { ...progress, joined: true } : progress };
  });
  const joined = rows.filter((row) => row.progress.joined).length;
  const votedAll = rows.filter((row) => row.progress.votedAll).length;
  const seenPlan = rows.filter((row) => row.progress.seenPlan).length;

  const reminder = groupReminder(rows.filter((row) => row.name !== me), { trip, ideas, link });

  // How the group voted: the totals, and the ideas with the most likes.
  const likes = ideas.reduce((sum, card) => sum + card.likes.length, 0);
  const passes = ideas.reduce((sum, card) => sum + card.skips.length, 0);
  const top = [...ideas]
    .filter((card) => card.likes.length + card.skips.length > 0)
    .sort((a, b) => b.likes.length - a.likes.length || a.skips.length - b.skips.length || a.name.localeCompare(b.name))
    .slice(0, 5);
  // Stops somebody has answered "Enjoyed?" on.
  const enjoyed = allCards.filter((card) => Object.keys(card.feedback || {}).length > 0);

  // `who` is a member's name, or "everyone" for the group's reminder.
  async function remind(who, text) {
    setSent({ who, how: await sendReminder(text) });
  }

  // "Save to my trips": puts this trip on the signed-in account.
  async function saveToAccount() {
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch(`/api/trips/${trip.id}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      await onClaimed();
    } catch (problem) {
      setSaveError(problem.message || "The trip could not be saved. Try again.");
    }
    setSaving(false);
  }

  return (
    <div className="people-in">
      <div className="people-head">
        <h1 className="display">People</h1>
        <p>
          {joined} of {trip.members.length} have joined.{" "}
          {ideas.length === 0 ? "There are no ideas to vote on yet" : `${votedAll} ${votedAll === 1 ? "has" : "have"} voted on everything`}
          {trip.planned_at ? `, and ${seenPlan} ${seenPlan === 1 ? "has" : "have"} seen the latest plan.` : "."}
        </p>
      </div>

      {/* The trip and the organizer's account. */}
      <section className="people-account" aria-label="Your account">
        {you?.ownsTrip ? (
          <>
            <p><CheckIcon size={16} /> Saved to your trips ({you.account.email}). You are the organizer on any device you sign in on.</p>
            <Link className="btn-quiet" href="/trips">Your trips</Link>
          </>
        ) : trip.has_owner ? (
          <p>This trip is saved to its organizer&apos;s account.</p>
        ) : you?.account ? (
          <>
            <p>Signed in as {you.account.email}. Save this trip to keep it on your trips page and open it from any device.</p>
            <button className="btn" onClick={saveToAccount} disabled={saving}>{saving ? "Saving" : "Save to my trips"}</button>
          </>
        ) : (
          <>
            <p>Want this trip on every device? Sign in, then save it to your trips.</p>
            <Link className="btn-quiet" href={`/signin?next=${encodeURIComponent(`/t/${trip.id}#people`)}`}>Sign in to save it</Link>
          </>
        )}
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
      </section>

      <section className="people-section" aria-labelledby="people-list-title">
        <h2 id="people-list-title" className="title">Who has done what</h2>
        {trip.members.length > 1 && (reminder ? (
          <div className="people-remind">
            <p>PLAN-IT cannot message your friends itself. It writes the reminder, and you send it in your group chat.</p>
            <pre>{reminder}</pre>
            <button className="btn" onClick={() => remind("everyone", reminder)}><BellIcon size={16} /> Send this reminder</button>
            {sent.who === "everyone" && sent.how === "copied" && <p className="people-remind-done" role="status"><CheckIcon size={16} /> Copied. Now paste it in your group chat.</p>}
          </div>
        ) : (
          <p className="people-remind-none"><CheckIcon size={16} /> Everyone is up to date. Nobody needs a reminder.</p>
        ))}
        <ul className="people-list">
          {rows.map(({ name, progress }) => {
            const seen = activity?.[name]?.last_seen_at;
            const nudge = name === me ? "" : reminderFor(name, progress, { trip, ideas, link });
            return (
              <li key={name} className="people-row">
                <Avatar members={trip.members} name={name} size={40} />
                <div className="people-who">
                  <strong>{name}{name === organizer && <small>Organizer</small>}{name === me && <small>You</small>}</strong>
                  <span>{name === me ? "Here now" : progress.joined ? `Last here ${timeAgo(seen)}` : "Has not opened the link yet"}</span>
                </div>
                <ul className="people-marks">
                  <Mark done={progress.joined}>{progress.joined ? "Joined" : "Not joined"}</Mark>
                  {/* Nothing to vote on yet means no vote mark, rather than "0 of 0" looking undone. */}
                  {ideas.length > 0 && <Mark done={progress.votedAll}>Voted on {progress.votes} of {ideas.length}</Mark>}
                  {trip.planned_at && <Mark done={progress.seenPlan}>{progress.seenPlan ? "Seen the plan" : "Has not seen the plan"}</Mark>}
                  {messages.length > 0 && <Mark done={progress.joined && progress.readChat}>{progress.joined && progress.readChat ? "Read the chat" : "Unread messages"}</Mark>}
                </ul>
                <div className="people-nudge">
                  {nudge ? (
                    <button className="btn-quiet" onClick={() => remind(name, nudge)} title={`Writes a reminder for you to send to ${name}`}>
                      {sent.who === name && sent.how === "copied" ? <><CheckIcon size={16} /> Copied, now send it</> : <><BellIcon size={16} /> Remind {name}</>}
                    </button>
                  ) : (
                    name !== me && <span className="people-done">All caught up</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="people-section" aria-labelledby="people-invite-title">
        <h2 id="people-invite-title" className="title">Invite friends</h2>
        <TripLink tripId={trip.id} />
      </section>

      {you?.isOrganizer && <OrganizerDevices tripId={trip.id} ownsTrip={you.ownsTrip} />}

      <section className="people-section" aria-labelledby="people-votes-title">
        <h2 id="people-votes-title" className="title">How the group voted</h2>
        {likes + passes === 0 ? (
          <p className="people-none">No votes yet. Send the trip link and ask everyone to vote.</p>
        ) : (
          <>
            <p className="people-total">
              {likes + passes} votes on {ideas.length} ideas: <b>{likes} into it</b>, {passes} {passes === 1 ? "pass" : "passes"}.
            </p>
            <ol className="people-top">
              {top.map((card) => (
                <li key={card.id}>
                  <button onClick={() => onOpenIdea(card.id)} aria-label={`${card.name}. Open the details`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {card.image_url ? <img src={card.image_url} alt="" loading="lazy" /> : <i>{firstLetter(card.name)}</i>}
                    <span className="people-top-text">
                      <strong>{card.name}</strong>
                      <span className="people-bar" aria-hidden="true">
                        <i style={{ width: `${Math.round((card.likes.length / trip.members.length) * 100)}%` }} />
                      </span>
                    </span>
                    <span className="people-top-count">{card.likes.length} into it, {card.skips.length} {card.skips.length === 1 ? "pass" : "passes"}</span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <section className="people-section" aria-labelledby="people-enjoyed-title">
        <h2 id="people-enjoyed-title" className="title">Enjoyed?</h2>
        {enjoyed.length === 0 ? (
          <p className="people-none">Nothing yet. After a stop, everyone can say if they enjoyed it from the stop&apos;s details on the plan.</p>
        ) : (
          <ul className="people-enjoyed">
            {enjoyed.map((card) => {
              const tally = feedbackTally(card.feedback);
              return (
                <li key={card.id}>
                  <strong>{card.name}</strong>
                  <span className="people-tally">
                    {FEEDBACK_ANSWERS.filter((answer) => tally[answer] > 0).map((answer) => (
                      <b key={answer} className={`people-answer people-answer-${answer}`}>{FEEDBACK_LABELS[answer]} {tally[answer]}</b>
                    ))}
                  </span>
                  <span className="people-said">
                    {FEEDBACK_ANSWERS.filter((answer) => tally[answer] > 0)
                      .map((answer) => `${FEEDBACK_LABELS[answer]}: ${listNames(Object.keys(card.feedback).filter((name) => card.feedback[name] === answer))}`)
                      .join(". ")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
