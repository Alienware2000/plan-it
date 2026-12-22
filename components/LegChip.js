"use client";

// The travel chip between two stops: "15 min walk".
//
// For the organizer it is a button. Tapping it opens a small list of the four
// ways to get there (walk, transit, drive, bike) with an estimated time each.
// Picking one changes that leg; the plan then re-times the stops after it.
// For everyone, the same list says where the journey starts and ends and which
// transit stops to use (see Journey).
//
// The times are estimates worked out from the distance (lib/travel.js). No
// maps service is asked, so nothing here costs money.
//
//   from, to   the two stops (cards), in order
//   legs       trip.legs: the modes already chosen
//   minutes    the travel time saved on the plan for this leg (to.travel_min)
//   onPick     (mode) => Promise, given to the organizer only
//   spare      optional words after the chip, like ", then 1 h free"
//   tight      true where there is little room (a short gap on the calendar):
//              the chip is then just the picture and the minutes

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { legBetween, legText, travelOptions } from "@/lib/travel";
import { BikeIcon, CarIcon, CheckIcon, TransitIcon, WalkIcon } from "./Icons";
import Journey from "./Journey";

const MODE_ICONS = { walk: WalkIcon, transit: TransitIcon, drive: CarIcon, bike: BikeIcon };

// The little picture for a way of travelling.
export function ModeIcon({ mode, size = 14 }) {
  const Icon = MODE_ICONS[mode];
  return Icon ? <Icon size={size} /> : null;
}

export default function LegChip({ from, to, legs, minutes, onPick, spare = "", tight = false }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(null);   // the mode being saved right now
  const [sized, setSized] = useState(0);        // goes up when the list has grown, so it is placed again
  const grew = useCallback(() => setSized((n) => n + 1), []);
  const chip = useRef(null);
  const list = useRef(null);

  const leg = legBetween(from, to, legs);
  const options = travelOptions(from, to, legs);
  const words = legText(minutes ?? leg.minutes, leg.mode);
  // "20 min" and " by transit" apart, so a narrow calendar column can show just the time.
  const time = legText(minutes ?? leg.minutes, null).replace(" travel", "");
  const way = words.slice(time.length);
  const canPick = Boolean(onPick) && options.length > 0;
  const label = (
    <>
      <ModeIcon mode={leg.mode} /> <span className="leg-chip-time">{time}</span>{!tight && <span className="leg-chip-way">{way}</span>}{spare}
    </>
  );

  function toggle(event) {
    event.stopPropagation();
    setOpen(!open);
  }

  // Puts the list just under the chip, or above it when there is no room
  // below, and always wholly inside the screen. It is measured once it is
  // drawn, so its real height is used (the stop's name can be long or short).
  useLayoutEffect(() => {
    if (!open || !list.current || !chip.current) return;
    const at = chip.current.getBoundingClientRect();
    const width = list.current.offsetWidth;
    const height = list.current.offsetHeight;
    const screenHeight = window.visualViewport?.height || window.innerHeight;
    const left = Math.min(Math.max(8, at.left + at.width / 2 - width / 2), window.innerWidth - width - 8);
    const below = at.bottom + 8;
    const above = at.top - height - 8;
    let top = below;
    if (below + height > screenHeight - 8) top = above >= 8 ? above : Math.max(8, screenHeight - height - 8);
    list.current.style.left = `${left}px`;
    list.current.style.top = `${top}px`;
  }, [open, sized]);

  // A tap anywhere else, Escape, or scrolling away closes the list. A small
  // shift of the page (a message above it disappears) only moves it along.
  useEffect(() => {
    if (!open) return;
    const openedAt = chip.current?.getBoundingClientRect().top ?? 0;
    const close = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "pointerdown" && (list.current?.contains(event.target) || chip.current?.contains(event.target))) return;
      if (event.type === "scroll" && chip.current && Math.abs(chip.current.getBoundingClientRect().top - openedAt) < 80) return grew();
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close);
    };
  }, [open, grew]);

  async function pick(mode) {
    setSaving(mode);
    await onPick(mode);
    setSaving(null);
    setOpen(false);
  }

  if (options.length === 0) {
    return (
      <span className={tight ? "leg-chip leg-chip-plain leg-chip-tight" : "leg-chip leg-chip-plain"} title={tight ? words : undefined}>
        {label}
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        ref={chip}
        className={["leg-chip", leg.chosen && "leg-chip-chosen", tight && "leg-chip-tight", open && "on"].filter(Boolean).join(" ")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${words} from ${from.name} to ${to.name}. ${canPick ? "Change how you get there, or see the stops." : "See the stops."}`}
        draggable={false}
        onClick={toggle}
      >
        {label}
      </button>
      {open && createPortal(
        <div className="leg-menu" ref={list} role="menu" aria-label={`How to get from ${from.name} to ${to.name}`}>
          {canPick && <p className="leg-menu-title">How do you get there?</p>}
          {canPick && options.map((option) => (
            <button key={option.mode} type="button" role="menuitemradio" aria-checked={option.selected} className={option.selected ? "on" : ""} disabled={saving !== null} onClick={() => pick(option.mode)}>
              <ModeIcon mode={option.mode} size={18} />
              <b>{option.label}</b>
              <span>{saving === option.mode ? "Saving" : legText(option.minutes, null).replace(" travel", "")}</span>
              <small>estimate</small>
              {option.selected && <CheckIcon size={16} />}
            </button>
          ))}
          {canPick && <p className="leg-menu-note">Estimates from the distance. Stops after this one that are not locked are re-timed.</p>}
          <Journey from={from} to={to} mode={leg.mode} onSize={grew} />
        </div>,
        document.body
      )}
    </>
  );
}
