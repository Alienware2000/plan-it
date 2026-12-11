"use client";

// The group chat panel. Whatever a member sends here (a message, a link,
// a pasted screenshot, or several links at once) is turned into Activity Cards.

import { useEffect, useRef, useState, Fragment } from "react";
import { findLinks, linkSource } from "@/lib/links";
import { CloseIcon, ImageIcon, ListIcon, SendIcon } from "./Icons";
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

export default function Chat({ trip, cards, messages, me, open, onSent, onOpenCard, onImport }) {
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

  // Keep the newest message in view, also when the chat tab is opened on a phone.
  const lastKey = shown.length ? `${shown.length}:${shown[shown.length - 1].status}` : "";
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
      aria-label="Add an idea by hand"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); attach(e.dataTransfer.files[0]); }}
    >
      <header className="chat-head">
        <h2>Add an idea by hand</h2>
        <p>Type a place, paste a link or drop a screenshot.</p>
        {onImport && <button className="btn-text chat-import" onClick={onImport}>Update from group chat</button>}
      </header>

      <div className="chat-scroll" ref={scroller}>
        {shown.length === 0 && (
          <p className="chat-empty">
            Nothing added by hand yet. Type a place name or drop a screenshot here.
          </p>
        )}
        {shown.map((message, i) => {
          const mine = message.sender === me;
          const firstOfRun = i === 0 || shown[i - 1].sender !== message.sender || shown[i - 1].status === "ask";
          const made = (message.card_ids || []).map((id) => cardsById[id]).filter(Boolean);
          const imageSrc = message.localImage || (message.has_image ? `/api/messages/${message.id}/image` : null);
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
                  <button key={card.id} className="mini" onClick={() => onOpenCard(card.id)} aria-label={`Show ${card.name} in the Activity Bank`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {card.image_url ? <img src={card.image_url} alt="" /> : <i>{card.name.slice(0, 1).toUpperCase()}</i>}
                    <span>
                      <small>Added to the bank</small>
                      <strong>{card.name}</strong>
                    </span>
                  </button>
                ))}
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
                  <span className="msg-name">Plan-It</span>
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
