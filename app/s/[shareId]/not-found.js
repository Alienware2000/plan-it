// What a wrong or old share link shows: /s/<something that is not a plan>.
// The share page calls notFound() when no trip has that share id, and
// Next.js then draws this instead of its own bare "404" page.

import Link from "next/link";

export default function ShareNotFound() {
  return (
    <main className="lost">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <span className="wordmark"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></span>
      <h1>This plan link does not lead anywhere</h1>
      <p>Check the link with whoever sent it, or start a trip of your own.</p>
      <Link className="btn" href="/">Start a trip</Link>
    </main>
  );
}
