// The home page: start a trip, open the demo trip, or (for an organizer who
// wants all their trips on one page) sign in. Friends never need an account.

import Link from "next/link";
import DemoButton from "@/components/DemoButton";
import StartTrip from "@/components/StartTrip";
import RecentTrips from "@/components/RecentTrips";
import PhotoFan from "@/components/PhotoFan";
import { getAccount } from "@/lib/auth";
import { listIdeas } from "@/lib/db";

export const dynamic = "force-dynamic"; // the photos come from the demo trip as it is now

// The demo trip's most liked places, for the photos on this page.
// If the demo trip is not there, the page simply has no photos.
async function demoPhotos() {
  try {
    const cards = await listIdeas("tokyo");
    return cards.sort((a, b) => b.likes.length - a.likes.length);
  } catch {
    return [];
  }
}

export default async function Home() {
  const [photos, account] = await Promise.all([demoPhotos(), getAccount()]);
  return (
    <div className="home grain">
      <div className="home-in">
      <header className="home-top">
        <span className="wordmark"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></span>
        <nav className="auth-links" aria-label="Account">
          <span className="auth-demo"><DemoButton /></span>
          {account ? (
            <Link className="btn-quiet auth-main-link" href="/trips">Your trips</Link>
          ) : (
            <>
              <Link className="auth-text-link" href="/signin">Sign in</Link>
              <Link className="btn-quiet auth-main-link" href="/signin?mode=signup">Create account</Link>
            </>
          )}
        </nav>
      </header>
      <RecentTrips />
      <main className="home-main">
        <section className="home-pitch">
          <p className="tagline">Take the trip out of the groupchat</p>
          <h1 className="display-xl">Turn the chat into a plan everyone voted for.</h1>
          <p>
            Friends send places, links and screenshots. Each one becomes a card,
            the group votes, and PLAN-IT drafts days you can actually pull off.
          </p>
          {/* On a phone the form is further down the page, so these two lead to it and to the demo. */}
          <div className="auth-demo-phone">
            <a className="btn home-start" href="#start">Start a trip</a>
            <DemoButton />
            <p>No account needed.</p>
          </div>
          <ol className="home-steps">
            <li><b>Collect</b> Every idea lands in one Activity Bank.</li>
            <li><b>Vote</b> Friends swipe on their phones, no account needed.</li>
            <li><b>Plan</b> The most liked ideas become a day-by-day itinerary.</li>
          </ol>
          <PhotoFan cards={photos} />
        </section>
        <section className="home-form" id="start" aria-label="Start a trip">
          <StartTrip />
          {!account && <p className="home-noaccount">No account needed. Sign in only if you want your trips on every device.</p>}
        </section>
      </main>
      <footer className="home-foot">
        <Link href="/privacy">Privacy</Link>
      </footer>
      </div>
    </div>
  );
}
