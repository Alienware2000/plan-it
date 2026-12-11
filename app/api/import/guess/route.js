// POST /api/import/guess  looks at a sample of a group chat and guesses the
// trip's destination and dates, to pre-fill the form.
// Body: { sample }   Returns { destination, startDate, endDate } ("" if unclear).

import { json, readBody } from "@/lib/http";
import { guessTrip } from "@/lib/llm";

export const maxDuration = 30;

const nextYear = (date) => `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`;
const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || "");

export async function POST(request) {
  const body = await readBody(request);
  const sample = String(body.sample || "").slice(0, 12000);
  try {
    const today = new Date().toISOString().slice(0, 10);
    const guess = await guessTrip({ sample, today });
    let start = isDate(guess.start_date) ? guess.start_date : "";
    let end = isDate(guess.end_date) && guess.end_date >= start ? guess.end_date : "";
    // "June 10 to 13" with no year means the next June, not one already gone.
    while (start && start < today) {
      start = nextYear(start);
      if (end) end = nextYear(end);
    }
    return json({ destination: guess.destination || "", startDate: start, endDate: end });
  } catch {
    return json({ destination: "", startDate: "", endDate: "" }); // the form just starts empty
  }
}
