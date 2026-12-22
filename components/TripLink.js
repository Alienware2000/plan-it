"use client";

// The trip's link with a Copy button, and what to do with it.
// Shown on the "Your trip is ready" screen and in the Invite friends sheet.

import { useState } from "react";
import { copyText } from "@/lib/copy";
import { CheckIcon, LinkIcon } from "./Icons";

export default function TripLink({ tripId }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window === "undefined" ? `/t/${tripId}` : `${window.location.origin}/t/${tripId}`;

  async function copy() {
    if (!(await copyText(link))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="trip-link">
      <div className="trip-link-row">
        <input readOnly value={link} aria-label="Trip link" onFocus={(e) => e.target.select()} />
        <button type="button" className="btn" onClick={copy}>
          {copied ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p>Send this to your group chat. Friends open it and pick their name. No accounts.</p>
    </div>
  );
}
