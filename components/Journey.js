"use client";

// Getting from one stop to the next, spelled out: where you start, where you
// end, and for transit which stop to go to, which line to take and where to
// get off. It opens inside the travel chip's menu (see LegChip).
//
// The stops and lines come from Transitous, a free public timetable run by
// volunteers. The browser asks it directly, only when somebody opens a chip.
// It does not cover every city, so there is always a link to the same journey
// in Google Maps as well.

import { useEffect, useState } from "react";
import { arriveAt, leaveFrom } from "@/lib/travel";
import { LinkIcon } from "./Icons";

const GOOGLE_MODES = { walk: "walking", transit: "transit", drive: "driving", bike: "bicycling" };
const LINE_WORDS = { SUBWAY: "Metro", TRAM: "Tram", BUS: "Bus", COACH: "Coach", FERRY: "Ferry", FUNICULAR: "Funicular", AERIAL_LIFT: "Cable car" };

const minutes = (seconds) => `${Math.max(1, Math.round(seconds / 60))} min`;
const point = (place) => `${place.lat},${place.lng}`;

// The next weekday at the time you would set off. Timetables only reach a few
// weeks ahead, so a trip next year is answered for a normal weekday now. The
// clock there is worked out from how far east the place is, near enough here.
function whenToAsk(place, minuteOfDay) {
  const day = new Date();
  do day.setUTCDate(day.getUTCDate() + 1); while ([0, 6].includes(day.getUTCDay()));
  day.setUTCHours(0, 0, 0, 0);
  const hoursAhead = Math.round(place.lng / 15);
  return new Date(day.getTime() + (minuteOfDay % 1440) * 60000 - hoursAhead * 3600000).toISOString();
}

// The answer as a few lines to read. Only the parts that matter: a change
// between platforms of one station is left out.
function stepsOf(trip) {
  const rides = trip.legs.filter((leg) => leg.mode !== "WALK");
  const first = trip.legs[0];
  const last = trip.legs[trip.legs.length - 1];
  const steps = [];
  if (first.mode === "WALK") steps.push({ text: `Walk ${minutes(first.duration)} to`, place: rides[0].from.name });
  for (const leg of rides) {
    const line = [LINE_WORDS[leg.mode] || "Train", leg.routeShortName || leg.displayName].filter(Boolean).join(" ");
    const count = (leg.intermediateStops?.length || 0) + 1;
    steps.push({
      line, towards: leg.headsign, from: leg.from.name, place: leg.to.name,
      text: "Get off at", after: `${count} ${count === 1 ? "stop" : "stops"}, ${minutes(leg.duration)}`,
    });
  }
  if (last.mode === "WALK") steps.push({ text: `Walk ${minutes(last.duration)} to`, end: true });
  return steps;
}

//   from, to   the two stops, in order
//   mode       the way of travelling chosen now
//   onSize     called when the words arrive, so the menu can fit itself again
export default function Journey({ from, to, mode, onSize }) {
  const start = leaveFrom(from);
  const end = arriveAt(to);
  const [route, setRoute] = useState(null); // null while asking, then { steps, total } or { none: true }

  useEffect(() => {
    let gone = false;
    const query = new URLSearchParams({
      fromPlace: point(start), toPlace: point(end), numItineraries: "3",
      time: whenToAsk(start, (from.start_min || 0) + (from.duration_min || 0)),
    });
    fetch(`https://api.transitous.org/api/v5/plan?${query}`, { signal: AbortSignal.timeout(9000) })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((answer) => {
        const trips = (answer.itineraries || []).filter((trip) => trip.legs.some((leg) => leg.mode !== "WALK"));
        const best = trips.sort((a, b) => a.duration - b.duration)[0];
        if (!gone) setRoute(best ? { steps: stepsOf(best), total: minutes(best.duration) } : { none: true });
      })
      .catch(() => { if (!gone) setRoute({ none: true }); });
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from.id, to.id]);

  useEffect(() => { onSize?.(); }, [route, onSize]);

  const google = `https://www.google.com/maps/dir/?api=1&origin=${point(start)}&destination=${point(end)}&travelmode=${GOOGLE_MODES[mode] || "transit"}`;
  return (
    <div className="journey">
      <dl className="journey-ends">
        <div><dt>From</dt><dd><b>{start.name || from.name}</b>{from.address && start === from && <span>{from.address}</span>}</dd></div>
        <div><dt>To</dt><dd><b>{end.name || to.name}</b>{to.address && end === to && <span>{to.address}</span>}</dd></div>
      </dl>
      <h4>By transit{route?.total && `, about ${route.total}`}</h4>
      {!route && <p role="status">Looking up the stops</p>}
      {route?.none && <p>We have no transit stops for this trip. Google Maps may know more.</p>}
      {route?.steps && (
        <ol>
          {route.steps.map((step, i) => (
            <li key={i}>
              {step.line && <span>Take <b>{step.line}</b>{step.towards && ` towards ${step.towards}`} from <b>{step.from}</b>. </span>}
              {step.text} <b>{step.end ? end.name || to.name : step.place}</b>{step.after && ` (${step.after})`}
            </li>
          ))}
        </ol>
      )}
      <a className="journey-link" href={google} target="_blank" rel="noreferrer"><LinkIcon size={16} /> Open in Google Maps</a>
      {route?.steps && <p className="journey-source">A normal weekday&rsquo;s timetable, from <a href="https://transitous.org/sources/" target="_blank" rel="noreferrer">Transitous</a>. Check again on the day.</p>}
    </div>
  );
}
