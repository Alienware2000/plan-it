"use client";

// The pieces for reading an exported WhatsApp chat:
//   readExportFile  turns the .txt or .zip the organizer picked into text
//   ExportSteps     how to get that file out of WhatsApp
//   ImportRun       sends the messages to the server in parts and shows progress

import { unzipSync, strFromU8 } from "fflate";
import { useEffect, useRef, useState } from "react";
import { linkSource } from "@/lib/links";

const PART = 24;          // messages per request: small enough that news comes back every few seconds
export const MOST = 600;  // a very long chat is read from its latest messages

// The text of the export. A .zip (iPhone, or Android with media) holds one .txt.
export async function readExportFile(file) {
  if (!/\.zip$/i.test(file.name)) return file.text();
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (entry) => /\.txt$/i.test(entry.name) });
  const first = Object.keys(files)[0];
  if (!first) throw new Error("There is no chat in that zip. Export the chat from WhatsApp again.");
  return strFromU8(files[first]);
}

export function ExportSteps() {
  const [phone, setPhone] = useState("iPhone");
  const steps = phone === "iPhone"
    ? ["Open the group chat and tap its name at the top.", "Scroll down, tap Export Chat, then Without Media.", "Save the file, then choose it here."]
    : ["Open the group chat and tap the three dots.", "Tap More, Export chat, then Without media.", "Save the file, then choose it here."];
  return (
    <div className="export">
      <div className="export-pick" role="group" aria-label="Your phone">
        {["iPhone", "Android"].map((kind) => (
          <button type="button" key={kind} className={kind === phone ? "on" : ""} aria-pressed={kind === phone} onClick={() => setPhone(kind)}>{kind}</button>
        ))}
      </div>
      <ol className="export-steps">
        {steps.map((step) => <li key={step}>{step}</li>)}
      </ol>
    </div>
  );
}

async function post(tripId, body) {
  const response = await fetch(`/api/trips/${tripId}/import`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

// Reads `messages` into the trip, part by part.
//   doneLabel   the words on the button once everything is read
//   onDone      called when the organizer presses that button
export function ImportRun({ tripId, messages, total, doneLabel, onDone }) {
  const [read, setRead] = useState(0);
  const [found, setFound] = useState(0);
  const [names, setNames] = useState([]);     // the ideas found so far, newest first
  const [aim, setAim] = useState(0.04);       // how far the bar is heading, 0 to 1
  const [known, setKnown] = useState(0);      // messages a past import already read
  const [failed, setFailed] = useState(0);    // messages in parts that could not be read
  const [unread, setUnread] = useState([]);   // links nobody explained
  const [finished, setFinished] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // run once, also when React mounts twice in development
    started.current = true;
    (async () => {
      for (let i = 0; i < messages.length; i += PART) {
        const part = messages.slice(i, i + PART);
        // While this part is being read the bar creeps most of the way through it.
        setAim(Math.min(i + PART * 0.85, messages.length) / messages.length);
        let result;
        try {
          result = await post(tripId, { messages: part });
        } catch {
          try {
            result = await post(tripId, { messages: part }); // one more try
          } catch {
            setFailed((n) => n + part.length);
          }
        }
        if (result) {
          setFound((n) => n + result.cards.length);
          setNames((list) => [...result.cards.map((card) => ({ id: card.id, name: card.name, by: card.suggested_by })).reverse(), ...list]);
          setKnown((n) => n + result.skipped);
          setUnread((list) => [...list, ...result.unread.map((item) => ({ ...item, answer: "", state: "open" }))]);
        }
        setRead(Math.min(i + PART, messages.length));
        setAim(Math.min(i + PART, messages.length) / messages.length);
      }
      setFinished(true);
    })();
  }, [tripId, messages]);

  function change(index, changes) {
    setUnread((list) => list.map((item, i) => (i === index ? { ...item, ...changes } : item)));
  }

  async function answer(index) {
    const item = unread[index];
    if (!item.answer.trim()) return;
    change(index, { state: "saving" });
    try {
      const result = await post(tripId, { answer: { sender: item.sender, link: item.link, name: item.answer } });
      if (result.cards.length > 0) {
        setFound((n) => n + result.cards.length);
        change(index, { state: "done", note: `Added ${result.cards.map((card) => card.name).join(", ")}` });
      } else if (result.duplicates.length > 0) {
        change(index, { state: "done", note: "Already in the bank" });
      } else {
        change(index, { state: "open", note: "No place found in that. Try the place's name." });
      }
    } catch {
      change(index, { state: "open", note: "That did not save. Try again." });
    }
  }

  const ideas = `${found} ${found === 1 ? "idea" : "ideas"}`;
  return (
    <div className="import-run">
      <p className="import-count" role="status">
        {finished
          ? `Read ${read - failed - known} ${known > 0 ? "new " : ""}messages.`
          : `Reading messages ${Math.min(read + 1, messages.length)} to ${Math.min(read + PART, messages.length)} of ${messages.length}…`}{" "}
        <b>{ideas} found.</b>
      </p>
      {!finished && <div className="import-bar"><i style={{ transform: `scaleX(${aim})` }} /></div>}
      {!finished && found === 0 && <p className="import-note">The first ideas show up after a few seconds. A long chat takes about a minute.</p>}
      {names.length > 0 && (
        <ul className="import-found" aria-label="Ideas found so far">
          {names.slice(0, finished ? 40 : 6).map((item) => (
            <li key={item.id}><b>{item.name}</b><span>from {item.by}</span></li>
          ))}
        </ul>
      )}
      {finished && total > messages.length && <p className="import-note">This is a long chat, so only its latest {messages.length} of {total} messages were read.</p>}
      {finished && known > 0 && <p className="import-note">{known} messages were already read last time and were left alone.</p>}
      {failed > 0 && <p className="form-error" role="alert">{failed} messages could not be read. Upload the same file again later to pick them up.</p>}

      {finished && unread.length > 0 && (
        <div className="unread">
          <h3>Couldn&rsquo;t read these. What are they?</h3>
          <ul>
            {unread.map((item, index) => (
              <li key={item.link + index}>
                <a href={item.link} target="_blank" rel="noreferrer">{linkSource(item.link)} link from {item.sender}</a>
                {item.text && <span className="unread-said">&ldquo;{item.text}&rdquo;</span>}
                {item.state === "done" ? (
                  <span className="unread-done">{item.note}</span>
                ) : (
                  <form onSubmit={(event) => { event.preventDefault(); answer(index); }}>
                    <input value={item.answer} onChange={(e) => change(index, { answer: e.target.value })} placeholder="The place's name" aria-label={`What is the ${linkSource(item.link)} link from ${item.sender}?`} />
                    <button className="btn-quiet" disabled={item.state === "saving" || !item.answer.trim()}>{item.state === "saving" ? "Adding" : "Add"}</button>
                  </form>
                )}
                {item.state !== "done" && item.note && <span className="unread-note">{item.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {finished && <button className="btn btn-big" onClick={() => onDone({ found })}>{doneLabel}</button>}
    </div>
  );
}
