// GET /api/auth/google/callback  where Google sends the browser back to.
// It checks the answer, finds or makes the account, signs it in and goes to
// "Your trips". Anything that goes wrong lands on the sign-in page with a
// short reason. See lib/google.js for the whole flow.

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { googleIsConfigured, startSession } from "@/lib/auth";
import { createAccount, getAccountByEmail, getAccountByGoogleSub, updateAccount } from "@/lib/db";
import { googleProfile, NEXT_COOKIE, safeNext, siteOrigin, STATE_COOKIE } from "@/lib/google";

export const dynamic = "force-dynamic";

// True when two strings are the same, compared in a way that takes the same
// time whether or not they match.
function same(a, b) {
  const one = Buffer.from(String(a || ""));
  const two = Buffer.from(String(b || ""));
  return one.length > 0 && one.length === two.length && timingSafeEqual(one, two);
}

export async function GET(request) {
  const origin = siteOrigin(request);
  const back = (reason) => Response.redirect(`${origin}/signin?error=${reason}`, 302);
  if (!googleIsConfigured()) return back("google-off");

  const query = new URL(request.url).searchParams;
  const code = query.get("code") || "";
  const store = await cookies();
  const state = store.get(STATE_COOKIE)?.value;
  const next = safeNext(store.get(NEXT_COOKIE)?.value);
  store.delete(STATE_COOKIE);
  store.delete(NEXT_COOKIE);

  // The person pressed Cancel at Google, or the answer is not for this browser.
  if (query.get("error")) return back("google-cancelled");
  if (!same(state, query.get("state")) || !code || code.length > 2000) return back("google-state");

  let profile;
  try {
    profile = await googleProfile(request, code);
  } catch (error) {
    console.warn("Google sign-in failed:", error.message);
    return back("google-failed");
  }

  // Find the account: by Google's id for the person, then by their email
  // (someone who made an account with a password first), else make one.
  let account = await getAccountByGoogleSub(profile.sub);
  if (!account) {
    const byEmail = await getAccountByEmail(profile.email);
    if (byEmail) account = await updateAccount(byEmail.id, { google_sub: profile.sub });
  }
  if (!account) {
    try {
      account = await createAccount({ email: profile.email, name: profile.name.slice(0, 60), googleSub: profile.sub });
    } catch (error) {
      console.warn("Could not make the account:", error.message);
      return back("google-failed");
    }
  }

  await startSession(account.id);
  return Response.redirect(`${origin}${next}`, 302);
}
