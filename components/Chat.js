"use client";

// The group chat: one thread for everyone on the trip. A message that names
// a place (or a link, a pasted screenshot, or several links at once) is also
// turned into Activity Cards. "Plan update" posts from the Export menu show
// up here as a card, and each message says who has seen it.

import { useEffect, useRef, useState, Fragment } from "react";
import { findLinks, fullLink, linkSource } from "@/lib/links";
import { listNames, seenBy } from "@/lib/people";
import { CalendarIcon, CloseIcon, ImageIcon, ListIcon, SendIcon } from "./Icons";
import LocateForm from "./LocateForm";
import { Avatar, firstLetter } from "./People";

// Shrinks a pasted or picked image so it is quick to send. It stays large
// enough to read the small print in a phone screenshot.
const LARGEST = 2_400_000; // characters; the server takes no more than 3 million
function shrinkImage(file, maxSide = 1800) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const pen = canvas.getContext("2d");
      pen.fillStyle = "#fff"; // see-through parts turn white, not black
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const small = canvas.toDataURL("image/jpeg", 0.85);
      if (small.length > LARGEST && maxSide > 800) resolve(shrinkImage(file, maxSide - 500));
      else resolve(small);
      URL.revokeObjectURL(image.src);
    };
    image.onerror = reject;
    image.src = URL.createObjectURL(file);
  });
}

// What the chat says when a message made no card, so nobody is left wondering.
const NO_CARD = {
  ask: () => "We couldn't tell which place that link is about. What's the place called?",
  ask_image: () => "We couldn't find a place in that picture. What's it called?",
  ask_unclear: () => "Which place is that? Send its full name, or a screenshot of it.",
  ask_elsewhere: (trip) => `That looks too far from ${trip.destination} for this trip, so it was not added.`,
};

const MOST_LINES = 12; // how many places from a pasted list are read in one go
const MOST_IMAGES = 6; // how many screenshots can be sent in one go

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
      <a key={i} href={fullLink(link)} target="_blank" rel="noreferrer" className="msg-link">{linkSource(link)} link</a>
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
  // Cards whose "no address" warning this person has put away.
  const [skipped, setSkipped] = useState(() => {
    try { return JSON.parse(localStorage.getItem(`plan-it:${trip.id}:no-address`)) || []; } catch { return []; }
  });
  function skip(cardId) {
    const list = [...skipped, cardId];
    setSkipped(list);
    try { localStorage.setItem(`plan-it:${trip.id}:no-address`, JSON.stringify(list)); } catch { /* private window: it is only remembered until the page closes */ }
  }
  const [text, setText] = useState("");
  const [images, setImages] = useState([]);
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
  const toBottom = () => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); };
  useEffect(toBottom, [lastKey, open]);

  async function attach(fileList) {
    const files = [...fileList];
    if (files.length === 0) return;
    setError("");
    const opened = await Promise.all(files.map((file) => shrinkImage(file).catch(() => null)));
    const good = opened.filter(Boolean);
    const room = MOST_IMAGES - images.length;
    setImages((list) => [...list, ...good].slice(0, MOST_IMAGES));
    if (good.length < files.length) setError(good.length === 0 ? "That file could not be opened as a picture. Try a screenshot, a JPG or a PNG." : "Some of those files could not be opened as pictures.");
    else if (good.length > room) setError(`${MOST_IMAGES} screenshots at a time. Send these first, then the rest.`);
  }

  function onPaste(event) {
    const files = [...event.clipboardData.files].filter((file) => file.type.startsWith("image/"));
    if (files.length > 0) {
      event.preventDefault();
      attach(files);
      return;
    }
    // Pasting several lines at once switches to "several ideas" mode.
    const pasted = event.clipboardData.getData("text");
    if (!bulk && pasted.trim().split("\n").filter((line) => line.trim()).length > 1) setBulk(true);
  }

  // Several screenshots go out as several messages, one place (or list) each,
  // so each gets its own card and its own answer. The words go with the first.
  async function send() {
    const body = text.trim();
    if ((!body && images.length === 0) || !me) return;
    const wasBulk = bulk;
    const pictures = images;
    setText("");
    setImages([]);
    setError("");
    setBulk(false);
    // A long list goes out in parts, so each part is read in good time.
    const lines = body.split("\n").filter((line) => line.trim());
    if (wasBulk && pictures.length === 0 && lines.length > MOST_LINES) {
      for (let i = 0; i < lines.length; i += MOST_LINES) await sendOne(lines.slice(i, i + MOST_LINES).join("\n"), null, true);
      return;
    }
    if (pictures.length < 2) return sendOne(body, pictures[0] || null, wasBulk);
    await Promise.all(pictures.map((picture, i) => sendOne(i === 0 ? body : "", picture, false)));
  }

  async function sendOne(body, image, wasBulk) {
    const draft = { id: `sending-${Date.now()}-${Math.random()}`, sender: me, text: body, localImage: image, status: "reading", card_ids: [] };
    setSending((list) => [...list, draft]);
    try {
      const response = await fetch(`/api/trips/${trip.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender: me, text: body, image, bulk: wasBulk }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The message could not be sent.");
      if (wasBulk && result.unread.length > 0 && result.cards.length > 0) {
        const why = (one) => `${one.line.length > 40 ? `${one.line.slice(0, 40)}…` : one.line} (${one.ask === "elsewhere" ? "too far from this trip" : "no place found"})`;
        setError((before) => `${before || "Not added:"} ${result.unread.map(why).join(", ")}`);
      }
      await onSent(result);
    } catch (problem) {
      setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and send again." : problem.message);
      // Nothing is lost: what was not sent goes back in the box.
      if (body) setText((now) => now || body);
      if (image) setImages((list) => [...list, image].slice(0, MOST_IMAGES));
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
      onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files); }}
    >
      <header className="chat-head">
        <h2>Group chat</h2>
        <p>Type a place, paste a link or add a screenshot. Each one becomes a card to vote on.</p>
        {onImport && <button className="btn-text chat-import" onClick={onImport}>Bring in a WhatsApp or iMessage chat</button>}
      </header>

      <div className="chat-scroll" ref={scroller}>
        {shown.length === 0 && (
          <p className="chat-empty">
            No messages yet. Say hi, or send a place to start the pile.
          </p>
        )}
        {shown.map((message, i) => {
          const mine = message.sender === me;
          const firstOfRun = i === 0 || shown[i - 1].sender !== message.sender || shown[i - 1].status in NO_CARD || shown[i - 1].kind === "plan_update";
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
                  {imageSrc && <img src={imageSrc} alt="Screenshot shared in the chat" className="bubble-image" onLoad={toBottom} />}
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
                    {card.image_url ? <img src={card.image_url} alt="" /> : <i>{firstLetter(card.name)}</i>}
                    <span>
                      <small>{message.status === "already" ? "Already in the bank" : "Added to the bank"}</small>
                      <strong>{card.name}</strong>
                    </span>
                  </button>
                ))}
                {/* No address was found: say so now, and take one here, not when the plan is already made. */}
                {message.status !== "reading" && made.filter((card) => card.lat == null && !skipped.includes(card.id)).map((card) => (
                  <LocateForm key={card.id} card={card} tripId={trip.id} me={me} onDone={onSent} onSkip={() => skip(card.id)} />
                ))}
                {seen && message.status !== "reading" && <span className="gc-seen">{seen}</span>}
              </div>
            </div>
          );
          if (!(message.status in NO_CARD)) return row;
          // No card: say why and ask. After a link, the next message from this
          // person becomes the card and keeps the link as its source.
          return (
            <Fragment key={message.id}>
              {row}
              <div className="msg msg-first">
                <span className="avatar avatar-app" style={{ width: 28, height: 28, fontSize: 12 }}>P</span>
                <div className="msg-body">
                  <span className="msg-name">PLAN-IT</span>
                  <div className="bubble"><span className="bubble-text">{NO_CARD[message.status](trip)}</span></div>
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
        {images.map((picture, i) => (
          <div className="composer-image" key={i}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picture} alt="Screenshot ready to send" />
            <button onClick={() => setImages((list) => list.filter((_, at) => at !== i))} aria-label="Remove this screenshot"><CloseIcon size={14} /></button>
          </div>
        ))}
        <div className="composer-row">
          <button className="icon-btn" onClick={() => fileInput.current?.click()} aria-label="Add screenshots" title="Add screenshots">
            <ImageIcon />
          </button>
          <button className={`icon-btn${bulk ? " icon-btn-on" : ""}`} onClick={() => setBulk(!bulk)} aria-pressed={bulk}
            aria-label="Add several places at once, one per line" title="Add several places at once, one per line">
            <ListIcon />
          </button>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => { attach(e.target.files); e.target.value = ""; }} />
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            onFocus={() => setTimeout(() => scroller.current?.scrollTo({ top: scroller.current.scrollHeight }), 350)}
            rows={bulk ? 5 : 1}
            placeholder={bulk ? "One place or link per line" : `Message as ${me || "..."}`}
            aria-label={bulk ? "Several links or ideas, one per line" : "Message"}
          />
          <button className="send" onClick={send} disabled={!text.trim() && images.length === 0} aria-label={bulk ? "Add all" : "Send"}>
            <SendIcon />
          </button>
        </div>
      </div>
    </section>
  );
}
