"use client";

// The "Export" button on the Plan tab and its menu:
//   PDF         downloads the plan as a PDF file
//   Video       records the trip being played on the map into a video file
//   Group chat  posts a day-by-day summary into the trip's group chat
//
// What it is given:
//   trip      the trip (name, destination, dates, members, legs, share_id)
//   cards     every card on the trip (ideas, events, stays and flights)
//   days      the plan, day by day, as daysFromCards (lib/itinerary.js) gives it
//   me        the name of the person using this browser
//   canEdit   true for the organizer
//   onPosted  call after posting to the group chat, so the chat refreshes
//
// Picking a choice opens a small sheet that shows what is happening: the
// stage for the PDF, a progress bar with Cancel for the video, and a preview
// to confirm before anything is posted to the group chat.
//
// It also works on the read-only share page. There is no group chat to post
// to there (no `me`), so that choice is left out.
//
// The work itself lives in lib/: plan-summary.js (the words, shared by all
// three), plan-pdf.js and plan-video.js. Those two are only loaded when used.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { planSummary, planUpdateText } from "@/lib/plan-summary";
import { copyText } from "@/lib/copy";
import { ChatIcon, CheckIcon, DownloadIcon, ExportIcon, FileIcon, VideoIcon, LinkIcon } from "./Icons";

const CHOICES = [
  ["link", "View-only link", "For people not on the trip, like family. They can look but not change anything", LinkIcon],
  ["pdf", "PDF", "A file to print or send", FileIcon],
  ["video", "Video", "The trip played on the map", VideoIcon],
  ["chat", "Group chat", "Post the plan to everyone", ChatIcon],
];

const TITLES = { link: "View-only link", pdf: "Export a PDF", video: "Export a video", chat: "Post to the group chat" };

// "1.2 MB", "340 KB"
function fileSize(bytes) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

// Hands a finished file to the browser to save.
function save(url, name) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
}

// On a small screen the menu can open below the edge: bring it into view, once.
const intoView = (menu) => { menu?.scrollIntoView({ block: "nearest" }); };

export default function PlanExport({ canEdit = false, trip, cards, days, me, onPosted }) {
  const [open, setOpen] = useState(false);
  // The sheet: null when closed, else
  //   { kind: "pdf" | "video" | "chat", phase: "confirm" | "working" | "done" | "error", ... }
  const [sheet, setSheet] = useState(null);
  const box = useRef(null);
  const stopper = useRef(null);   // cancels a video that is being recorded
  const fileUrl = useRef(null);   // the finished file, held in memory until the sheet closes

  // Only someone on the trip can post to its group chat.
  const canPost = Boolean(trip.id && me && trip.members?.includes(me));
  const choices = CHOICES.filter(([key]) => (key === "chat" ? canPost : key === "link" ? canEdit && trip.share_id : true));

  // The read-only link: built from the trip's share id, or, on the share
  // page itself, the address of the page.
  function shareUrl() {
    if (trip.share_id) return `${window.location.origin}/s/${trip.share_id}`;
    return window.location.pathname.startsWith("/s/") ? window.location.origin + window.location.pathname : "";
  }

  // A click anywhere else, or Escape, closes the menu.
  useEffect(() => {
    if (!open) return;
    const close = (event) => { if (event.key === "Escape" || (event.type === "pointerdown" && !box.current?.contains(event.target))) setOpen(false); };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  // Leaving the page stops a recording and lets go of the file.
  useEffect(() => () => {
    stopper.current?.abort();
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
  }, []);

  function closeSheet() {
    stopper.current?.abort();
    stopper.current = null;
    if (fileUrl.current) URL.revokeObjectURL(fileUrl.current);
    fileUrl.current = null;
    setSheet(null);
  }

  // Escape closes the sheet, except in the middle of the work (Cancel is there for that).
  useEffect(() => {
    if (!sheet || sheet.phase === "working") return;
    const onKey = (event) => { if (event.key === "Escape") closeSheet(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet]);

  // Keeps the finished file and starts the download.
  function finish(kind, result, extra = {}) {
    fileUrl.current = URL.createObjectURL(result.blob);
    save(fileUrl.current, result.filename);
    setSheet({ kind, phase: "done", url: fileUrl.current, name: result.filename, size: fileSize(result.blob.size), ...extra });
  }

  async function makePdf() {
    setSheet({ kind: "pdf", phase: "working", stage: "Getting ready" });
    try {
      const { makePlanPdf } = await import("@/lib/plan-pdf");
      const result = await makePlanPdf({
        trip, cards, days, shareUrl: shareUrl(),
        onStage: (stage) => setSheet((now) => (now?.kind === "pdf" && now.phase === "working" ? { ...now, stage } : now)),
      });
      finish("pdf", result, { pages: result.pages });
    } catch (problem) {
      console.error(problem);
      setSheet({ kind: "pdf", phase: "error", message: "The PDF could not be made. Try again." });
    }
  }

  async function makeVideo() {
    setSheet({ kind: "video", phase: "working", stage: "Getting ready", done: 0, total: 0 });
    const control = new AbortController();
    stopper.current = control;
    try {
      const { recordPlanVideo, videoSupport, VIDEO_UNSUPPORTED } = await import("@/lib/plan-video");
      if (!videoSupport()) { setSheet({ kind: "video", phase: "error", message: VIDEO_UNSUPPORTED, offerPdf: true }); return; }
      const result = await recordPlanVideo({
        trip, cards, days,
        portrait: window.innerWidth < 600, // an upright video on a phone, a wide one on a laptop
        signal: control.signal,
        onProgress: (progress) => { if (!control.signal.aborted) setSheet((now) => (now?.kind === "video" && now.phase === "working" ? { ...now, ...progress } : now)); },
      });
      if (control.signal.aborted) return;
      finish("video", result, { seconds: result.seconds });
    } catch (problem) {
      if (problem.name === "AbortError" || control.signal.aborted) return; // cancelled: the sheet is already closed
      console.error(problem);
      setSheet({ kind: "video", phase: "error", message: problem.message || "The video could not be made. Try again.", offerPdf: true });
    }
  }

  // The group chat post is shown first, and only sent when confirmed.
  function previewPost() {
    setSheet({ kind: "chat", phase: "confirm", text: planUpdateText(planSummary(trip, cards, days), shareUrl()) });
  }

  async function post() {
    setSheet((now) => ({ ...now, phase: "working" }));
    try {
      const response = await fetch(`/api/trips/${trip.id}/plan-update`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "That did not post. Try again.");
      setSheet({ kind: "chat", phase: "done" });
      onPosted?.();
    } catch (problem) {
      setSheet({ kind: "chat", phase: "error", message: problem.message || "That did not post. Try again." });
    }
  }

  async function copyLink() {
    const copied = await copyText(shareUrl());
    setSheet({ kind: "link", phase: "done", url: shareUrl(), copied });
  }

  function choose(key) {
    setOpen(false);
    if (key === "link") copyLink();
    if (key === "pdf") makePdf();
    if (key === "video") makeVideo();
    if (key === "chat") previewPost();
  }

  function openChat() {
    closeSheet();
    window.location.hash = "chat";
  }

  return (
    <div className="plan-export" ref={box}>
      <button type="button" className={canEdit ? "btn" : "btn-quiet"} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ExportIcon size={18} /> Save or share
      </button>
      {open && (
        <ul className="plan-export-menu" role="menu" ref={intoView} aria-label="Export the plan">
          {choices.map(([key, label, hint, Icon]) => (
            <li key={key} role="none">
              <button type="button" role="menuitem" onClick={() => choose(key)}>
                <Icon size={20} />
                <b>{label}</b>
                <span>{hint}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {sheet && createPortal(
        <div className="sheet-back plan-export-back" onClick={(event) => { if (event.target === event.currentTarget && sheet.phase !== "working") closeSheet(); }}>
          <div className="sheet plan-export-sheet" role="dialog" aria-modal="true" aria-labelledby="plan-export-title">
            <h2 id="plan-export-title">{TITLES[sheet.kind]}</h2>
            <SheetBody sheet={sheet} trip={trip} onClose={closeSheet} onPost={post} onPdf={makePdf} onRetry={sheet.kind === "pdf" ? makePdf : sheet.kind === "video" ? makeVideo : previewPost} onOpenChat={openChat} />
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

// What the sheet shows for each kind of export at each point.
function SheetBody({ sheet, trip, onClose, onPost, onPdf, onRetry, onOpenChat }) {
  const { kind, phase } = sheet;

  if (phase === "error") {
    return (
      <>
        <p className="plan-export-problem" role="alert">{sheet.message}</p>
        <div className="plan-export-actions">
          {sheet.offerPdf && <button type="button" className="btn-quiet" onClick={onPdf}><FileIcon size={18} /> Export the PDF</button>}
          {!sheet.offerPdf && <button type="button" className="btn-quiet" onClick={onRetry}>Try again</button>}
          <button type="button" className="btn" onClick={onClose} autoFocus>Close</button>
        </div>
      </>
    );
  }

  // ----- view-only link -----
  if (kind === "link") {
    return (
      <>
        {sheet.copied && <p className="plan-export-ready" role="status"><CheckIcon size={18} /> Copied. Paste it wherever you like.</p>}
        <input className="plan-export-link" readOnly value={sheet.url} aria-label="View-only link" onFocus={(event) => event.target.select()} />
        <p className="plan-export-note">Anyone with this link can look at the plan. They cannot vote or change anything. Friends who are coming need Invite friends instead.</p>
        <div className="plan-export-actions">
          <button type="button" className="btn" onClick={onClose} autoFocus>Done</button>
        </div>
      </>
    );
  }

  // ----- PDF -----
  if (kind === "pdf" && phase === "working") {
    return (
      <>
        <p role="status">{sheet.stage} <span className="dots"><i /><i /><i /></span></p>
        <div className="plan-export-bar plan-export-bar-busy" aria-hidden="true"><i /></div>
        <p className="plan-export-note">A cover with the whole trip on the map, then the plan day by day.</p>
      </>
    );
  }
  if (kind === "pdf") {
    return (
      <>
        <p className="plan-export-ready" role="status"><CheckIcon size={18} /> Saved to your downloads.</p>
        <p className="plan-export-file"><b>{sheet.name}</b><span>{sheet.pages} pages, {sheet.size}</span></p>
        <div className="plan-export-actions">
          <a className="btn-quiet" href={sheet.url} download={sheet.name}><DownloadIcon size={18} /> Download again</a>
          <button type="button" className="btn" onClick={onClose} autoFocus>Done</button>
        </div>
      </>
    );
  }

  // ----- video -----
  if (kind === "video" && phase === "working") {
    const recording = sheet.total > 0 && sheet.stage !== "Loading the map";
    const share = sheet.total > 0 ? Math.min(1, (sheet.done + (recording ? 0.5 : 0)) / (sheet.total + 1)) : 0;
    return (
      <>
        <p role="status">
          {sheet.stage === "Recording" && sheet.name ? <>Recording stop {sheet.done + 1} of {sheet.total}: <b>{sheet.name}</b></> : <>{sheet.stage} <span className="dots"><i /><i /><i /></span></>}
        </p>
        <div className="plan-export-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-label="Recording progress">
          <i style={{ transform: `scaleX(${share})` }} />
        </div>
        <p className="plan-export-note">
          The map flies from stop to stop while it is filmed{sheet.about > 0 ? `, about ${Math.max(5, Math.round(sheet.about / 5) * 5)} seconds in all` : ""}. Keep this tab open.
        </p>
        <div className="plan-export-actions">
          <button type="button" className="btn-quiet" onClick={onClose}>Cancel</button>
        </div>
      </>
    );
  }
  if (kind === "video") {
    return (
      <>
        <p className="plan-export-ready" role="status"><CheckIcon size={18} /> Saved to your downloads.</p>
        <video className="plan-export-video" src={sheet.url} controls playsInline muted aria-label={`The ${trip.name} tour`} />
        <p className="plan-export-file"><b>{sheet.name}</b><span>{sheet.seconds} seconds, {sheet.size}</span></p>
        <div className="plan-export-actions">
          <a className="btn-quiet" href={sheet.url} download={sheet.name}><DownloadIcon size={18} /> Download again</a>
          <button type="button" className="btn" onClick={onClose} autoFocus>Done</button>
        </div>
      </>
    );
  }

  // ----- group chat -----
  if (phase === "done") {
    return (
      <>
        <p className="plan-export-ready" role="status"><CheckIcon size={18} /> Posted. Everyone on the trip can see it.</p>
        <div className="plan-export-actions">
          <button type="button" className="btn-quiet" onClick={onClose}>Done</button>
          <button type="button" className="btn" onClick={onOpenChat} autoFocus><ChatIcon size={18} /> Open the group chat</button>
        </div>
      </>
    );
  }
  return (
    <>
      <p>This goes into the group chat as a Plan update, with the read-only link.</p>
      <pre className="plan-export-preview" tabIndex={0} aria-label="What will be posted">{sheet.text}</pre>
      <div className="plan-export-actions">
        <button type="button" className="btn-quiet" onClick={onClose} disabled={phase === "working"}>Cancel</button>
        <button type="button" className="btn" onClick={onPost} disabled={phase === "working"} autoFocus>
          {phase === "working" ? "Posting" : "Post to the group chat"}
        </button>
      </div>
    </>
  );
}
