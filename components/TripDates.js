"use client";

// The From and To boxes of a new trip, with a line under them that says how
// long the trip is, or what is wrong. (A phone's date picker lets people pick
// an end before the start, so this is checked here and not left to the phone.)

import { datesProblem, tripLength } from "@/lib/trip-dates";

const addDays = (date, days) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

// onChange({ startDate, endDate })
export default function TripDates({ startDate, endDate, onChange }) {
  // A new first day keeps the trip as long as it was, the way calendars do.
  function pickStart(value) {
    let end = endDate;
    if (value && endDate && value > endDate) {
      const days = startDate ? tripLength(startDate, endDate) : 1;
      end = addDays(value, Math.max(days, 1) - 1);
    }
    onChange({ startDate: value, endDate: end });
  }

  const both = Boolean(startDate && endDate);
  const wrong = both ? datesProblem(startDate, endDate) : "";
  const days = both && !wrong ? tripLength(startDate, endDate) : 0;
  return (
    <div className="create-when">
      <div className="create-dates">
        <label>
          From
          {!startDate && <em className="create-pick" aria-hidden="true">Pick a day</em>}
          <input type="date" value={startDate} onChange={(e) => pickStart(e.target.value)} required />
        </label>
        <label>
          To
          {!endDate && <em className="create-pick" aria-hidden="true">Pick a day</em>}
          <input type="date" value={endDate} onChange={(e) => onChange({ startDate, endDate: e.target.value })} aria-invalid={Boolean(wrong)} required />
        </label>
      </div>
      {both && <p className={wrong ? "create-length create-length-wrong" : "create-length"} role="status">{wrong || `${days} ${days === 1 ? "day" : "days"}`}</p>}
    </div>
  );
}
