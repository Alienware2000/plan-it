// GET /api/trips/:tripId/flight?number=BA117  which airports a flight joins.
// Used by the "Flight or travel" form. Answers { flights }: often one, but a number
// can mean several, and then the person picks theirs. (`flight` is the likeliest.)

import { getTrip } from "@/lib/db";
import { findFlights } from "@/lib/flights";
import { json, problem } from "@/lib/http";

export async function GET(request, { params }) {
  const { tripId } = await params;
  if (!(await getTrip(tripId))) return problem("Trip not found", 404);
  const number = new URL(request.url).searchParams.get("number") || "";
  let flights;
  try {
    flights = await findFlights(number);
  } catch {
    return problem("The flight list did not answer. Fill in the two airports yourself.", 502);
  }
  if (flights.length === 0) return problem("We do not know that flight number. Check it, or fill in the two airports yourself.", 404);
  return json({ flights, flight: flights[0] });
}
