// The privacy page: /privacy
// A short, plain-words account of what PLAN-IT stores and why.
// Google asks for a page like this before "Continue with Google" can be
// offered to everyone, and it is linked from the home and sign-in pages.

import Link from "next/link";

export const metadata = { title: "Privacy on PLAN-IT" };

export default function PrivacyPage() {
  return (
    <div className="home grain auth-page">
      <div className="home-in">
        <header className="home-top">
          <Link href="/" className="wordmark" aria-label="PLAN-IT home"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        </header>
        <main className="auth-main">
          <article className="auth-card privacy-card">
            <h1 className="privacy-title">Privacy</h1>
            <p className="privacy-lead">
              PLAN-IT is a student project for planning group trips. This page says
              what it keeps, in plain words. Last updated December 21, 2026.
            </p>

            <h2>What PLAN-IT stores</h2>
            <ul>
              <li><strong>Trips.</strong> The trip name, dates, ideas, votes, the plan, and the messages people post in a trip.</li>
              <li><strong>Names in a trip.</strong> The first name each person types when they join. Friends never need an account.</li>
              <li><strong>Organizer accounts.</strong> If you create an account: your name, your email address, and a scrambled (hashed) form of your password. The password itself is never stored.</li>
              <li><strong>Imported chats.</strong> If you import a WhatsApp chat, PLAN-IT reads it to find places and keeps the ideas it found, with who suggested each one.</li>
            </ul>

            <h2>Signing in with Google</h2>
            <p>
              If you choose Continue with Google, Google tells PLAN-IT your name and
              your email address so it can sign you in. That is all it asks for.
              PLAN-IT cannot see your Google password, your contacts, your mail or
              your files, and it never posts anything on your behalf.
            </p>

            <h2>How it is used</h2>
            <p>
              Only to run the app: to show your trips, count votes and build the
              plan. PLAN-IT has no ads, does not sell or share personal details,
              and does not send marketing email.
            </p>

            <h2>Other services it relies on</h2>
            <ul>
              <li>The database is hosted by Supabase and the site by Vercel.</li>
              <li>Messages you add are sent to an AI service (Anthropic) to pick out the places mentioned.</li>
              <li>Place names and addresses are looked up with Google Places, OpenStreetMap and Wikipedia to find where they are and a photo.</li>
              <li>Opening a travel time on the plan asks Transitous, a public timetable, how to get from one stop to the next. It is sent the two places, not who you are.</li>
              <li>A flight number you type is looked up in two public flight lists (adsb.lol and adsbdb.com) to find its airports.</li>
            </ul>

            <h2>Cookies</h2>
            <p>
              One cookie keeps an organizer signed in, and one for each trip you
              start marks this browser as its organizer. Your browser also remembers
              the name you chose in each trip and the last few trips you opened,
              so the home page can lead you back to them. That list stays on
              your device. There is no tracking and no advertising cookies.
            </p>

            <h2>Who can see a trip</h2>
            <p>
              Anyone with a trip link can open that trip, so share the link only
              with the people on the trip.
            </p>

            <h2>Removing your details</h2>
            <p>
              To have an account or a trip deleted, open an issue on the{" "}
              <a href="https://github.com/Alienware2000/plan-it/issues">project page on GitHub</a>{" "}
              and it will be removed.
            </p>

            <Link href="/" className="btn-quiet auth-back">Back to PLAN-IT</Link>
          </article>
        </main>
      </div>
    </div>
  );
}
