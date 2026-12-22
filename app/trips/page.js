// "Your trips": /trips. The page a signed-in organizer lands on. It lists
// every trip saved to their account, with a photo and where each one stands:
// who has joined, who has voted, how many ideas and stops, what is waiting.

import Link from "next/link";
import { redirect } from "next/navigation";
import SignOutButton from "@/components/SignOutButton";
import { PlusIcon } from "@/components/Icons";
import { getAccount } from "@/lib/auth";
import { FEEDBACK_ANSWERS, FEEDBACK_LABELS } from "@/lib/cards";
import { listOwnerTrips } from "@/lib/db";
import { formatDates } from "@/lib/trip-dates";
import { firstLetter } from "@/components/People";

export const dynamic = "force-dynamic";
export const metadata = { title: "Your trips on PLAN-IT" };

// One line that says where a trip stands and what the organizer does next.
function statusOf(summary) {
  if (summary.suggestions > 0) return `${summary.suggestions} suggested ${summary.suggestions === 1 ? "change" : "changes"} waiting for you`;
  if (summary.planned) return "The plan is made";
  if (summary.ideas === 0) return "No ideas yet";
  if (summary.voted === 0) return "Waiting for the first votes";
  return summary.voted >= summary.members ? "Everyone has voted. Ready to plan." : "Collecting votes";
}

export default async function TripsPage() {
  const account = await getAccount();
  if (!account) redirect("/signin?next=/trips");
  const trips = await listOwnerTrips(account.id);

  return (
    <div className="trips">
      <header className="trips-top">
        <Link href="/" className="wordmark" aria-label="PLAN-IT home"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        <div className="trips-account">
          <span className="trips-who" title={account.email}>{account.name}</span>
          <SignOutButton />
        </div>
      </header>

      <main className="trips-main">
        <div className="trips-head">
          <div>
            <h1 className="display">Your trips</h1>
            <p>
              {trips.length === 0
                ? `Signed in as ${account.email}.`
                : `${trips.length} ${trips.length === 1 ? "trip" : "trips"} you organize. Signed in as ${account.email}.`}
            </p>
          </div>
          <Link className="btn" href="/trips/new"><PlusIcon size={18} /> New trip</Link>
        </div>

        {trips.length === 0 ? (
          <div className="trips-empty">
            <h2 className="title">No trips here yet</h2>
            <p>Start one and it shows up on this page. Already made a trip on this device? Open it and choose Save to my trips.</p>
            <Link className="btn" href="/trips/new">Start a trip</Link>
          </div>
        ) : (
          <ul className="trips-list">
            {trips.map((trip) => {
              const s = trip.summary;
              const votes = s.likes + s.passes;
              return (
                <li key={trip.id}>
                  <Link className="trips-card" href={`/t/${trip.id}`} aria-label={`Open ${trip.name}`}>
                    <div className="trips-photo">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {trip.photo ? <img src={trip.photo} alt="" /> : <span aria-hidden="true">{firstLetter(trip.name)}</span>}
                      <b className={s.suggestions > 0 ? "trips-status trips-status-waiting" : "trips-status"}>{statusOf(s)}</b>
                    </div>
                    <div className="trips-body">
                      <h2>{trip.name}</h2>
                      <p className="trips-where">{trip.destination}, {formatDates(trip.start_date, trip.end_date)}</p>
                      <dl className="trips-stats">
                        <div><dt>Joined</dt><dd>{s.joined} <small>of {s.members}</small></dd></div>
                        <div><dt>Voted</dt><dd>{s.voted} <small>of {s.members}</small></dd></div>
                        <div><dt>Ideas</dt><dd>{s.ideas}</dd></div>
                        <div><dt>Stops planned</dt><dd>{s.planned ? s.stops : 0}</dd></div>
                      </dl>
                      {votes > 0 && (
                        <div className="trips-votes">
                          <span className="trips-bar" aria-hidden="true"><i style={{ width: `${Math.round((s.likes / votes) * 100)}%` }} /></span>
                          <span>{s.likes} into it, {s.passes} {s.passes === 1 ? "pass" : "passes"}</span>
                        </div>
                      )}
                      {s.enjoyed.total > 0 && (
                        <p className="trips-enjoyed">
                          <b>Enjoyed?</b>{" "}
                          {FEEDBACK_ANSWERS.filter((answer) => s.enjoyed[answer] > 0).map((answer) => `${s.enjoyed[answer]} ${FEEDBACK_LABELS[answer].toLowerCase()}`).join(", ")}
                        </p>
                      )}
                      <span className="trips-open">Open the trip</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
