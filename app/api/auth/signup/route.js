// POST /api/auth/signup  makes an organizer account and signs it in.
// Body: { name, email, password }
// Friends never need this: it is only for an organizer who wants all their
// trips on one page.

import { cleanEmail, hashPassword, isEmail, passwordProblem, publicAccount, startSession } from "@/lib/auth";
import { createAccount } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

export async function POST(request) {
  const body = await readBody(request);
  const name = String(body.name || "").trim();
  const email = cleanEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!name) return problem("Tell us your name.");
  if (name.length > 60) return problem("That name is too long.");
  if (!isEmail(email) || email.length > 200) return problem("That does not look like an email address.");
  const wrong = passwordProblem(password);
  if (wrong) return problem(wrong);
  if (password.length > 200) return problem("That password is too long.");

  let account;
  try {
    account = await createAccount({ email, name, passwordHash: hashPassword(password) });
  } catch (error) {
    if (error.message === "That email already has an account.") {
      return problem("That email already has an account. Sign in instead.", 409);
    }
    throw error;
  }
  await startSession(account.id);
  // Only the safe parts go back to the browser, never the password hash.
  return json({ account: publicAccount(account) }, 201);
}
