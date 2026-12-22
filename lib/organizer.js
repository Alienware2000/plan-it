// Who may run a trip. Server only.
//
// Friends have no logins: they open the trip link and pick their name. The
// organizer can change the plan, so for them a name is not enough. They prove
// who they are in one of two ways:
//
//   1. a private key for the trip, kept in a cookie on their browser. It is
//      put there when they start the trip, or when they open their private
//      organizer link on another device.
//   2. being signed in to the account the trip is saved to.
//
// A trip made before keys existed has neither. It stays open, going by the
// name alone, until its organizer opens a private link (scripts/organizer-link.mjs
// makes one) or saves the trip to an account. From then on it is locked.

import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getAccount, ownsTrip } from "./auth";
import { organizerOf } from "./cards";
import { activateOrganizerKey, getOrganizerKey, saveOrganizerKey } from "./db";
import { problem } from "./http";

const KEEP_DAYS = 400; // the longest a browser keeps any cookie
const cookieName = (tripId) => `planit_organizer_${tripId}`;

function sameKey(a, b) {
  const [x, y] = [Buffer.from(String(a || "")), Buffer.from(String(b || ""))];
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

async function keepKey(tripId, key) {
  (await cookies()).set(cookieName(tripId), key, {
    httpOnly: true,                                // scripts on the page cannot read it
    sameSite: "lax",                               // not sent along with other sites' forms
    secure: process.env.NODE_ENV === "production", // https only on the live site
    path: `/api/trips/${tripId}`,                  // only sent to this trip's own routes
    maxAge: KEEP_DAYS * 86400,
  });
}

// This browser no longer runs the trip by itself (used when an account takes over).
export async function forgetKey(tripId) {
  (await cookies()).set(cookieName(tripId), "", { path: `/api/trips/${tripId}`, maxAge: 0 });
}

// Gives a brand new trip its key. With `keep`, this browser holds on to it.
// (Someone signed in does not need to: their account is their proof.)
export async function lockNewTrip(tripId, { keep }) {
  const key = randomBytes(24).toString("base64url");
  await saveOrganizerKey(tripId, key);
  if (keep) await keepKey(tripId, key);
}

// { locked, isOrganizer, account } for the person making this request.
//   locked       the organizer has to prove who they are
//   isOrganizer  this person has
export async function organizerStatus(trip) {
  const [saved, account, jar] = await Promise.all([getOrganizerKey(trip.id), getAccount(), cookies()]);
  const holdsKey = Boolean(saved?.active) && sameKey(jar.get(cookieName(trip.id))?.value, saved.key);
  return {
    locked: Boolean(trip.owner_account) || Boolean(saved?.active),
    isOrganizer: ownsTrip(trip, account) || holdsKey,
    account,
  };
}

// For anything a member does under their name. Returns null when it is fine,
// or the answer to send back. Nobody can act under the organizer's name on a
// locked trip but the organizer.
export async function checkMember(trip, member) {
  if (typeof member !== "string" || !trip.members.includes(member)) return problem("Pick your name first.");
  if (member !== organizerOf(trip)) return null;
  const { locked, isOrganizer } = await organizerStatus(trip);
  if (locked && !isOrganizer) return problem(`${member} is the organizer of this trip. Pick your own name.`, 403);
  return null;
}

// For what only the organizer may do. Returns null, or the answer to send back.
export async function checkOrganizer(trip, member, what = "change the plan") {
  if (member !== organizerOf(trip)) return problem(`Only ${organizerOf(trip)} can ${what}.`, 403);
  return (await checkMember(trip, member)) && problem(`Only ${organizerOf(trip)} can ${what}. If that is you, open your private organizer link or sign in.`, 403);
}

// The organizer opens their private link: check it and remember it here.
export async function acceptKey(tripId, key) {
  const saved = await getOrganizerKey(tripId);
  if (!saved || !sameKey(key, saved.key)) return false;
  if (!saved.active) await activateOrganizerKey(tripId);
  await keepKey(tripId, saved.key);
  return true;
}

// The key to put in the organizer's private link. With `fresh`, a new one is
// made and every link and browser that had the old one stops working.
// (Call it only for someone organizerStatus says is the organizer.)
export async function keyForLink(tripId, { fresh = false } = {}) {
  const saved = fresh ? null : await getOrganizerKey(tripId);
  if (saved?.active) return saved.key;
  const key = randomBytes(24).toString("base64url");
  await saveOrganizerKey(tripId, key);
  await keepKey(tripId, key);
  return key;
}
