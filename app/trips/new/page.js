// "New trip" from "Your trips": /trips/new. The same two ways to start a trip
// as the home page (import the group chat, or start empty). A trip made here
// is saved to the signed-in account.

import Link from "next/link";
import { redirect } from "next/navigation";
import StartTrip from "@/components/StartTrip";
import { getAccount } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "New trip on PLAN-IT" };

export default async function NewTripPage() {
  const account = await getAccount();
  if (!account) redirect("/signin?next=/trips/new");

  return (
    <div className="trips">
      <header className="trips-top">
        <Link href="/" className="wordmark" aria-label="PLAN-IT home"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        <div className="trips-account">
          <Link className="btn-quiet" href="/trips">Your trips</Link>
        </div>
      </header>
      <main className="trips-main trips-new">
        <h1 className="display">New trip</h1>
        <p className="trips-new-lead">It is saved to your account, {account.name}, and shows up on Your trips.</p>
        <section className="home-form" aria-label="Start a trip">
          <StartTrip />
        </section>
      </main>
    </div>
  );
}
