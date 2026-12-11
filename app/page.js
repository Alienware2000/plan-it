// The home page: start a trip, or open the demo trip.

import Link from "next/link";
import CreateTripForm from "@/components/CreateTripForm";

export default function Home() {
  return (
    <div className="home grain">
      <div className="home-in">
      <header className="home-top">
        <span className="wordmark">Plan-It</span>
        <Link href="/t/tokyo" className="btn-quiet">Open the Tokyo demo trip</Link>
      </header>
      <main className="home-main">
        <section className="home-pitch">
          <h1 className="display-xl">Get the trip out of the group chat.</h1>
          <p>
            Friends send places, TikToks and screenshots. Each one becomes a card,
            the group votes, and Plan-It drafts days you can actually pull off.
          </p>
          <ol className="home-steps">
            <li><b>Collect</b> Every idea lands in one Activity Bank.</li>
            <li><b>Vote</b> Friends swipe on their phones, no account needed.</li>
            <li><b>Plan</b> The most liked ideas become a day-by-day itinerary.</li>
          </ol>
        </section>
        <section className="home-form" aria-label="Start a trip">
          <h2>Start a trip</h2>
          <CreateTripForm />
        </section>
      </main>
      </div>
    </div>
  );
}
