// Turning a password into something safe to keep, and checking one later.
//
// A password is never saved as typed. It is run through scrypt (a slow,
// one-way scramble built into Node) with a random "salt", and only the result
// is kept. Checking a password scrambles the attempt the same way and
// compares. This file only needs Node, so the seed script can use it too.

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;

// "hunter2" -> "scrypt$<salt>$<hash>", ready to save in accounts.password_hash.
export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, KEY_LENGTH).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

// True when `password` is the one that was hashed into `saved`.
// An account with no password (Google only) never matches.
export function checkPassword(password, saved) {
  const [scheme, salt, hash] = String(saved || "").split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const known = Buffer.from(hash, "hex");
  const tried = scryptSync(String(password), salt, known.length);
  return known.length === tried.length && timingSafeEqual(known, tried);
}
