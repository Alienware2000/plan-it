// GET /api/auth/google  starts "Continue with Google": sends the browser to
// Google's own sign-in page. See lib/google.js for the whole flow.
// Optional: ?next=/t/abc  the page to land on afterwards.

import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { googleIsConfigured } from "@/lib/auth";
import { googleSignInUrl, NEXT_COOKIE, safeNext, siteOrigin, STATE_COOKIE } from "@/lib/google";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!googleIsConfigured()) {
    return Response.redirect(`${siteOrigin(request)}/signin?error=google-off`, 302);
  }
  // A random value Google hands back to us. The callback only carries on if
  // it matches this cookie, which proves the answer is for this browser.
  const state = randomBytes(24).toString("hex");
  const next = safeNext(new URL(request.url).searchParams.get("next"));
  const store = await cookies();
  const tenMinutes = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 };
  store.set(STATE_COOKIE, state, tenMinutes);
  store.set(NEXT_COOKIE, next, tenMinutes);
  return Response.redirect(googleSignInUrl(request, state), 302);
}
