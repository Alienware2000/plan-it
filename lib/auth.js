// Signing in, for organizers who want an account. Server only.
//
// Friends never need any of this: anyone with a trip link still joins by
// picking their name. An account only lets an organizer see all their trips
// on one page and be recognised as the organizer on any device.
//
// How it works:
//   - A password is hashed with scrypt before it is saved (lib/passwords.js).
//   - Signing in makes a long random token. The browser keeps it in a cookie
//     that scripts on the page cannot read (httpOnly); the database keeps
//     only a hash of it (the sessions table).
//   - getAccount() reads the cookie and answers who is signed in.

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { createSessionRow, deleteSessionRow, getSessionAccount } from "./db";
import { checkPassword, hashPassword } from "./passwords.js";

export { checkPassword, hashPassword };

export const SESSION_COOKIE = "planit_session";
const SESSION_DAYS = 30;

// The fingerprint of a session token that is saved in the database.
function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

// ---------- small checks the sign-in forms share ----------

// "  Alex@Example.com " -> "alex@example.com"
export function cleanEmail(email) {
  return String(email || "").trim().toLowerCase();
}

export function isEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail(email));
}

// Returns what is wrong with a new password, in words, or "" when it is fine.
export function passwordProblem(password) {
  if (String(password || "").length < 8) return "Use a password of at least 8 characters.";
  return "";
}

// The parts of an account that are safe to send to the browser.
export function publicAccount(account) {
  return account ? { id: account.id, email: account.email, name: account.name } : null;
}

// "Continue with Google" is only offered when both of these are set.
export function googleIsConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// ---------- sessions ----------

// Signs this browser in as the account: saves a session and sets the cookie.
// Call it from a route handler (cookies cannot be set while a page renders).
export async function startSession(accountId) {
  const token = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000);
  await createSessionRow(hashToken(token), accountId, expires.toISOString());
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,                                  // scripts on the page cannot read it
    sameSite: "lax",                                 // sent when following a link here, not from other sites' forms
    secure: process.env.NODE_ENV === "production",   // https only on the live site
    path: "/",
    expires,
  });
}

// Who is signed in on this request: { id, email, name }, or null for nobody.
// Works in pages, layouts and route handlers.
export async function getAccount() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    return publicAccount(await getSessionAccount(hashToken(token)));
  } catch {
    return null; // the database could not be reached: treat as signed out
  }
}

// Signs this browser out: forgets the session and clears the cookie.
// Call it from a route handler.
export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await deleteSessionRow(hashToken(token)).catch(() => {});
  store.delete(SESSION_COOKIE);
}

// True when the signed-in account is the one this trip belongs to.
// `account` is what getAccount() returned.
export function ownsTrip(trip, account) {
  return Boolean(account && trip.owner_account && trip.owner_account === account.id);
}
