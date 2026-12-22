// Prints the private organizer link of a trip. For two cases:
//   - a trip made before organizer keys existed (opening the link locks it)
//   - an organizer who lost their browser's cookie and has no account
//
//   node --env-file=.env.production.local scripts/organizer-link.mjs https://your-site <tripId> [<tripId> ...]
//
// Send each link only to that trip's organizer: whoever opens it runs the trip.

import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const [site, ...tripIds] = process.argv.slice(2);
if (!/^https?:\/\//.test(site || "") || tripIds.length === 0) {
  console.error("Usage: scripts/organizer-link.mjs <site address> <tripId> [<tripId> ...]");
  process.exit(1);
}
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });

for (const id of tripIds) {
  const { data: trip } = await db.from("trips").select("name, organizer, members").eq("id", id).maybeSingle();
  if (!trip) { console.log(`${id}: no such trip`); continue; }
  let { data: saved } = await db.from("organizer_keys").select("key").eq("trip_id", id).maybeSingle();
  if (!saved) {
    // Not active yet: the trip works as before until the link is opened.
    saved = { key: randomBytes(24).toString("base64url") };
    const { error } = await db.from("organizer_keys").insert({ trip_id: id, key: saved.key, active: false });
    if (error) throw new Error(error.message);
  }
  console.log(`${trip.name}, for ${trip.organizer || trip.members[0]}:\n  ${site.replace(/\/$/, "")}/t/${id}/organizer#${saved.key}`);
}
