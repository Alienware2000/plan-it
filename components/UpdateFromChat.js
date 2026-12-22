"use client";

// "Update from group chat": the organizer uploads a newer export of the same
// WhatsApp chat, and only messages the trip has not read before are added.

import { useState } from "react";
import { parseWhatsApp } from "@/lib/whatsapp";
import { useEscape } from "@/lib/use-escape";
import { ExportSteps, ImportRun, MOST, readExportFile } from "./ChatImport";

export default function UpdateFromChat({ tripId, onClose }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  useEscape(onClose, !messages);

  async function pickFile(file) {
    if (!file) return;
    setError("");
    try {
      const parsed = parseWhatsApp(await readExportFile(file));
      if (parsed.messages.length === 0) throw new Error("No messages found in that file. Choose the .txt or .zip that WhatsApp's Export chat made.");
      setMessages(parsed.messages);
    } catch (problem) {
      setError(problem.message || "That file could not be opened.");
    }
  }

  return (
    <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && !messages && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="update-title">
        <h2 id="update-title">Update from group chat</h2>
        {messages ? (
          <ImportRun tripId={tripId} messages={messages.slice(-MOST)} total={messages.length} doneLabel="Done" onDone={onClose} />
        ) : (
          <div className="start">
            <p>Export the chat again and choose the new file. Only messages PLAN-IT has not read before are added.</p>
            <ExportSteps />
            <label className="btn btn-big file-btn">
              Choose the exported file
              <input type="file" accept=".txt,.zip,text/plain,application/zip" onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ""; }} />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn-text" onClick={onClose}>Not now</button>
          </div>
        )}
      </div>
    </div>
  );
}
