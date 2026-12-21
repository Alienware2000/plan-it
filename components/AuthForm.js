"use client";

// The sign-in page's form. One card with two modes: "Sign in" for an
// organizer who has an account, "Create account" for one who does not.
// With `google` true it also offers "Continue with Google".
//
// Friends never see this: they join a trip from its link, with no account.

import Link from "next/link";
import { useState } from "react";

// What went wrong on the way back from Google, in words (see the callback route).
const GOOGLE_ERRORS = {
  "google-off": "Google sign-in is not set up on this site. Use your email and password.",
  "google-cancelled": "Google sign-in was cancelled. Try again, or use your email and password.",
  "google-state": "That Google sign-in took too long or came from another tab. Try again.",
  "google-failed": "Google could not sign you in just now. Try again, or use your email and password.",
};

// Google's "G", as their sign-in button guidelines ask for.
function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z" />
    </svg>
  );
}

// `next` is the page to open after signing in. `startMode` is "signin" or "signup".
export default function AuthForm({ google = false, next = "/trips", startMode = "signin", errorCode = "" }) {
  const [mode, setMode] = useState(startMode === "signup" ? "signup" : "signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(GOOGLE_ERRORS[errorCode] || "");
  const [busy, setBusy] = useState(false);
  const creating = mode === "signup";

  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch(creating ? "/api/auth/signup" : "/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(creating ? { name, email, password } : { email, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      // A full page load, so the next page is drawn already signed in.
      window.location.assign(next);
    } catch (problem) {
      setError(problem.message === "Failed to fetch" ? "No connection. Check the internet and try again." : problem.message || "That did not work. Try again.");
      setBusy(false);
    }
  }

  function switchTo(nextMode) {
    setMode(nextMode);
    setError("");
  }

  return (
    <div className="auth-card">
      <h1 className="title">{creating ? "Create your account" : "Sign in"}</h1>
      <p className="auth-lead">
        {creating
          ? "For the organizer. Keep every trip you plan on one page."
          : "For organizers. Open any of your trips from one page."}
      </p>

      <div className="auth-switch" role="tablist" aria-label="Sign in or create an account">
        <button type="button" role="tab" aria-selected={!creating} className={creating ? "" : "on"} onClick={() => switchTo("signin")}>Sign in</button>
        <button type="button" role="tab" aria-selected={creating} className={creating ? "on" : ""} onClick={() => switchTo("signup")}>Create account</button>
      </div>

      {google && (
        <>
          <a className="btn-quiet btn-big auth-google" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
            <GoogleMark /> Continue with Google
          </a>
          <p className="auth-or"><span>or with email</span></p>
        </>
      )}

      <form className="create" onSubmit={submit}>
        {creating && (
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="Alex" required />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" placeholder="you@example.com" required />
        </label>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={creating ? "new-password" : "current-password"} minLength={creating ? 8 : undefined} placeholder={creating ? "At least 8 characters" : "Your password"} required />
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-big" disabled={busy}>
          {busy ? (creating ? "Creating your account" : "Signing in") : (creating ? "Create account" : "Sign in")}
        </button>
      </form>

      <p className="auth-note">
        Joining a friend&apos;s trip? You do not need an account. Open the link they sent and pick your name.
      </p>
      <Link className="btn-text auth-back" href="/">Back to the home page</Link>
      <p className="auth-fine">
        What PLAN-IT keeps about you is on the <Link href="/privacy">privacy page</Link>.
      </p>
    </div>
  );
}
