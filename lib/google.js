// "Continue with Google", written out by hand. Server only.
//
// The steps (this is the standard OAuth "code" flow):
//   1. /api/auth/google sends the browser to Google with our client id, the
//      address to come back to, and a random `state` we also keep in a cookie.
//   2. Google asks the person to pick their account, then sends the browser
//      back to /api/auth/google/callback with a one-time `code` and the state.
//   3. The callback checks the state is the one we made (so the answer really
//      belongs to this browser), swaps the code for an access token, and asks
//      Google who that is. We only trust an email Google says is verified.
//
// It needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (see .env.example).

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USER_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export const STATE_COOKIE = "planit_oauth_state";
export const NEXT_COOKIE = "planit_oauth_next";

// The site's own address, e.g. "https://plan-it.example.com". Behind a host
// like Vercel the request arrives through a proxy, which says what the
// visitor really typed in these two headers.
export function siteOrigin(request) {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || url.host;
  const protocol = request.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  return `${protocol}://${host}`;
}

// The address Google sends people back to. It must be registered, exactly,
// in the Google Cloud Console.
export function redirectUri(request) {
  return `${siteOrigin(request)}/api/auth/google/callback`;
}

// Where to send the person after signing in. Only a page on this site is
// allowed ("/trips", "/t/abc"), never another website.
export function safeNext(next) {
  const path = String(next || "");
  return /^\/(?!\/)[\w\-./?=&#%]*$/.test(path) ? path : "/trips";
}

// Step 1: the Google address to send the browser to.
export function googleSignInUrl(request, state) {
  const query = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `${AUTH_URL}?${query}`;
}

// Step 3: swaps the one-time code for the person's Google profile.
// Returns { sub, email, name } or throws with the reason.
export async function googleProfile(request, code) {
  const tokenResponse = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(request),
      grant_type: "authorization_code",
    }),
  });
  const tokens = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || !tokens.access_token) throw new Error("Google did not accept the sign-in.");

  const userResponse = await fetch(USER_URL, { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  const user = await userResponse.json().catch(() => ({}));
  if (!userResponse.ok || !user.sub || !user.email) throw new Error("Google did not say who you are.");
  // Google marks whether it has checked the email belongs to this person.
  if (user.email_verified !== true && user.email_verified !== "true") throw new Error("That Google account's email is not verified.");
  return { sub: String(user.sub), email: String(user.email), name: String(user.name || user.given_name || user.email.split("@")[0]) };
}
