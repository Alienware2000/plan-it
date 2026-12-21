"use client";

// The group chat: one thread for everyone on the trip. A message that names
// a place (or a link, a pasted screenshot, or several links at once) is also
// turned into Activity Cards. "Plan update" posts from the Export menu show
// up here as a card, and each message says who has seen it.

import { useEffect, useRef, useState, Fragment } from "react";
import { findLinks, linkSource } from "@/lib/links";
import { listNames, seenBy } from "@/lib/people";
import { CalendarIcon, CloseIcon, ImageIcon, ListIcon, SendIcon } from "./Icons";
import { Avatar } from "./People";

// Shrinks a pasted or picked image so it is quick to send and to read.
function shrinkImage(file, maxSide = 1100) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(image.src);
      resolve(canvas.toDataURL("image/jpeg", 0.78));
    };
    image.onerror = reject;
    image.src = URL.createObjectURL(file);
  });
}

// Shows message text with each link shortened to where it points, e.g. "TikTok link".
function MessageText({ text }) {
  const links = findLinks(text);
  if (links.length === 0) return text;
  const parts = [];
  let rest = text;
  links.forEach((link, i) => {
    const at = rest.indexOf(link);
    if (at > 0) parts.push(rest.slice(0, at));
    parts.push(
      <a key={i} href={link} target="_blank" rel="noreferrer" className="msg-link">{linkSource(link)} link</a>
    );
    rest = rest.slice(at + link.length);
  });
  if (rest) parts.push(rest);
  return parts;
}

// A "Plan update" post, shown as a card. Its text is written by the export
// (see lib/plan-summary.js) in a fixed shape:
//   Plan update: <trip name>
//   (blank line)
//   Friday, May 14
//   9 AM  Ueno Park
//   (blank line between days)
//   See the full plan: <link>
// If the text is not in that shape it is shown as it is, with its line breaks.
function PlanUpdate({ text }) {
  const [all, setAll] = useState(false); // a long plan starts folded to its first two days
  const blocks = String(text || "").trim().split(/\n\s*\n/).map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean)).filter((lines) => lines.length > 0);
  const title = blocks[0]?.[0] || "";
  if (!/^plan update/i.test(title) || blocks.length < 2) {
    return <div className="gc-plan"><p className="gc-plan-raw"><MessageText text={text} /></p></div>;
  }

  // The link is on the last line. Everything between is one block per day.
  const days = blocks.slice(1).map((lines) => [...lines]);
  let link = "";
  const lastDay = days[days.length - 1];
  const lastLine = lastDay[lastDay.length - 1];
  if (findLinks(lastLine).length > 0) {
    link = findLinks(lastLine)[0];
    lastDay.pop();
    if (lastDay.length === 0) days.pop();
  }
  const tripName = title.replace(/^plan update:?\s*/i, "");

  return (
    <div className="gc-plan">
      <p className="gc-plan-label"><CalendarIcon size={14} /> Plan update</p>
      {tripName && <strong className="gc-plan-title">{tripName}</strong>}
      {(all ? days : days.slice(0, 2)).map(([heading, ...stops], i) => (
        <div className="gc-plan-day" key={i}>
          <b>{heading}</b>
          <ul>
            {stops.map((line, j) => {
              // "9 AM  Ueno Park": the time, two spaces, the place.
              const [time, ...rest] = line.split(/\s{2,}/);
              return rest.length > 0
                ? <li key={j}><span>{time}</span>{rest.join(" ")}</li>
                : <li key={j} className="gc-plan-note">{line}</li>;
            })}
          </ul>
        </div>
      ))}
      {days.length > 2 && (
        <button className="gc-plan-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? "Show less" : `Show all ${days.length} days`}
        </button>
      )}
      {link && <a className="gc-plan-link" href={link} target="_blank" rel="noreferrer">See the full plan</a>}
    </div>
  );
}

// "Seen by Maya and Jordan", under a message. `names` are the members who
// had the chat open after it was sent; `others` is everyone but the sender.
// The person looking is left out of the names: they know they have seen it.
function seenText(names, others, me, mine) {
  if (others.length === 0) return "";
  if (names.length === others.length) return "Seen by everyone";
  const shown = names.filter((name) => name !== me);
  if (shown.length === 0) return mine ? "Sent, not seen yet" : "";
  return `Seen by ${listNames(shown)}`;
}

// `activity` is the trip's record of who has seen what (see lib/people.js);
// it is what the "Seen by" lines are made from.
export default function Chat({ trip, cards, messages, activity = {}, me, open, onSent, onOpenCard, onImport }) {
  const [text, setText] = useState("");
  const [image, setImage] = useState(null);
  const [bulk, setBulk] = useState(false);
  const [sending, setSending] = useState([]); // messages on their way to the server
  const [error, setError] = useState("");
  const scroller = useRef(null);
  const fileInput = useRef(null);
  const cardsById = Object.fromEntries(cards.map((card) => [card.id, card]));

  // Messages still being sent are shown at once, below the saved ones.
  // (The server's copy of a message we are still sending is hidden until it is done.)
  const saved = messages.filter((m) => !(sending.length > 0 && m.sender === me && m.status === "reading"));
  const shown = [...saved, ...sending];

  // Who has seen each message, as words. A line is only shown where it
  // changes, so a run of messages seen by the same people says so once.
  const seenLines = shown.map((message) => {
    if (!message.created_at) return ""; // still on its way
    const others = trip.members.filter((name) => name !== message.sender);
    return seenText(seenBy(message, activity, trip.members), others, me, message.sender === me);
  });

  // Keep the newest message in view, also when the chat tab is opened on a phone.
  // (The "Seen by" line under the last message counts too, so it is not cut off.)
  const lastKey = shown.length ? `${shown.length}:${shown[shown.length - 1].status}:${seenLines[seenLines.length - 1]}` : "";
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [lastKey, open]);

  async function attach(file) {
    if (!file || !file.type.startsWith("image/")) return;
    try {
      setImage(await shrinkImage(file));
      setError("");
    } catch {
      setError("That image could not be opened. Try a PNG or JPG.");
    }
  }

  function onPaste(event) {
    const file = [...event.clipboardData.files].find((f) => f.type.startsWith("image/"));
    if (file) {
      event.preventDefault();
      attach(file);
      return;
    }
    // Pasting several lines at once switches to "several ideas" mode.
    const pasted = event.clipboardData.getData("text");
    if (!bulk && pasted.trim().split("\n").filter((line) => line.trim()).length > 1) setBulk(true);
  }

  async function send() {
    const body = text.trim();
    if ((!body && !image) || !me) return;
    const draft = { id: `sending-${Date.now()}`, sender: me, text: body, localImage: image, status: "reading", card_ids: [] };
    setSending((list) => [...list, draft]);
    setText("");
    setImage(null);
    setError("");
    const wasBulk = bulk;
    setBulk(false);

    try {
      const response = await fetch(`/api/trips/${trip.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: me, text: body, image, bulk: wasBulk }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The message could not be sent.");
      if (wasBulk && result.unread > 0 && result.cards.length > 0) {
        setError(`${result.unread} of those links could not be opened. Send each one again with the place name.`);
      }
      await onSent(result);
    } catch (problem) {
      setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and send again." : problem.message);
      setText(body);
    } finally {
      setSending((list) => list.filter((m) => m.id !== draft.id));
    }
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !bulk) {
      event.preventDefault();
      send();
    }
  }

  return (
    <section
      className="chat"
      aria-label="Group chat"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files[0]); }}
    >
      <header className="chat-head">
        <h2>Group chat</h2>
        <p>Everyone on the trip. Places, links and screenshots become cards.</p>
        {onImport && <button className="btn-text chat-import" onClick={onImport}>Update from group chat</button>}
      </header>

      <div className="chat-scroll" ref={scroller}>
        {shown.length === 0 && (
          <p className="chat-empty">
            No messages yet. Say hi, or send a place to start the pile.
          </p>
        )}
        {shown.map((message, i) => {
          const mine = message.sender === me;
          const firstOfRun = i === 0 || shown[i - 1].sender !== message.sender || shown[i - 1].status === "ask" || shown[i - 1].kind === "plan_update";
          const made = (message.card_ids || []).map((id) => cardsById[id]).filter(Boolean);
          const imageSrc = message.localImage || (message.has_image ? `/api/messages/${message.id}/image` : null);
          // Say who has seen it under the last message, and wherever the answer changes.
          const seen = seenLines[i] && (i === shown.length - 1 || shown[i + 1].sender !== message.sender || seenLines[i + 1] !== seenLines[i]) ? seenLines[i] : "";

          // A "Plan update" post is a card, not a bubble, and makes no ideas.
          if (message.kind === "plan_update") {
            return (
              <div key={message.id} className={`msg msg-first gc-plan-row${mine ? " msg-mine" : ""}`}>
                {!mine && <Avatar members={trip.members} name={message.sender} size={28} />}
                <div className="msg-body">
                  <span className="msg-name">{mine ? "You shared the plan" : `${message.sender} shared the plan`}</span>
                  <PlanUpdate text={message.text} />
                  {seen && <span className="gc-seen">{seen}</span>}
                </div>
              </div>
            );
          }

          const row = (
            <div key={message.id} className={`msg${mine ? " msg-mine" : ""}${firstOfRun ? " msg-first" : ""}`}>
              {!mine && (firstOfRun ? <Avatar members={trip.members} name={message.sender} size={28} /> : <span className="msg-indent" />)}
              <div className="msg-body">
                {!mine && firstOfRun && (
                  <span className="msg-name">{message.sender}</span>
                )}
                <div className="bubble">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {imageSrc && <img src={imageSrc} alt="Screenshot shared in the chat" className="bubble-image" />}
                  {message.text && <span className="bubble-text"><MessageText text={message.text} /></span>}
                </div>
                {message.status === "reading" && (
                  <span className="msg-reading" role="status">
                    Reading your message…
                    <span className="dots"><i /><i /><i /></span>
                  </span>
                )}
                {/* The card this message became: a small photo and the name. */}
                {message.status !== "reading" && made.map((card) => (
                  <button key={card.id} className="mini" onClick={() => onOpenCard(card.id)} aria-label={`${card.name}. Open the details`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {card.image_url ? <img src={card.image_url} alt="" /> : <i>{card.name.slice(0, 1).toUpperCase()}</i>}
                    <span>
                      <small>Added to the bank</small>
                      <strong>{card.name}</strong>
                    </span>
                  </button>
                ))}
                {seen && message.status !== "reading" && <span className="gc-seen">{seen}</span>}
              </div>
            </div>
          );
          if (message.status !== "ask") return row;
          // A link we could not read: ask for the name. The next message from
          // this person becomes the card and keeps the link as its source.
          return (
            <Fragment key={message.id}>
              {row}
              <div className="msg msg-first">
                <span className="avatar avatar-app" style={{ width: 28, height: 28, fontSize: 12 }}>P</span>
                <div className="msg-body">
                  <span className="msg-name">PLAN-IT</span>
                  <div className="bubble"><span className="bubble-text">We couldn&apos;t open that one. What&apos;s the place called?</span></div>
                </div>
              </div>
            </Fragment>
          );
        })}
      </div>

      <div className="composer">
        {error && <p className="composer-error" role="alert">{error}</p>}
        {bulk && (
          <p className="composer-hint">
            One link or idea per line. Each line becomes its own card.
            <button onClick={() => setBulk(false)}>Cancel</button>
          </p>
        )}
        {image && (
          <div className="composer-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image} alt="Screenshot ready to send" />
            <button onClick={() => setImage(null)} aria-label="Remove screenshot"><CloseIcon size={14} /></button>
          </div>
        )}
        <div className="composer-row">
          <button className="icon-btn" onClick={() => fileInput.current?.click()} aria-label="Add a screenshot" title="Add a screenshot">
            <ImageIcon />
          </button>
          <button className={`icon-btn${bulk ? " icon-btn-on" : ""}`} onClick={() => setBulk(!bulk)} aria-pressed={bulk}
            aria-label="Paste several links at once" title="Paste several links at once">
            <ListIcon />
          </button>
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => { attach(e.target.files[0]); e.target.value = ""; }} />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onFocus={() => setTimeout(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }), 350)}
            rows={bulk ? 5 : 1}
            placeholder={bulk ? "Paste your links here" : `Message as ${me || "..."}`}
            aria-label={bulk ? "Several links or ideas, one per line" : "Message"}
          />
          <button className="send" onClick={send} disabled={!text.trim() && !image} aria-label={bulk ? "Add all" : "Send"}>
            <SendIcon />
          </button>
        </div>
      </div>
    </section>
  );
}
