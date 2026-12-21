// POST /api/auth/signin  signs an organizer in with email and password.
// Body: { email, password }

import { checkPassword, cleanEmail, isEmail, publicAccount, startSession } from "@/lib/auth";
import { getAccountByEmail } from "@/lib/db";
import { json, problem, readBody } from "@/lib/http";

// The same words whether the email is unknown or the password is wrong, so
// nobody can use this to find out who has an account.
const NO_MATCH = "That email and password do not match.";

export async function POST(request) {
  const body = await readBody(request);
  const email = cleanEmail(body.email);
  const password = typeof body.password === "string" ? body.password : "";

  if (!isEmail(email)) return problem("Type the email you signed up with.");
  if (!password) return problem("Type your password.");
  if (password.length > 200) return problem(NO_MATCH, 401);

  const account = await getAccountByEmail(email);
  // An account made with Google has no password, so it never matches here.
  if (!account || !checkPassword(password, account.password_hash)) return problem(NO_MATCH, 401);

  await startSession(account.id);
  return json({ account: publicAccount(account) });
}
