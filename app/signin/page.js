// The sign-in page: /signin  (and /signin?mode=signup to create an account).
// Only organizers use it. ?next=/t/abc says where to go afterwards.

import Link from "next/link";
import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getAccount, googleIsConfigured } from "@/lib/auth";
import { safeNext } from "@/lib/google";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in to PLAN-IT" };

export default async function SignInPage({ searchParams }) {
  const query = await searchParams;
  const next = safeNext(query.next);
  // Already signed in: go straight on.
  if (await getAccount()) redirect(next);

  return (
    <div className="home grain auth-page">
      <div className="home-in">
        <header className="home-top">
          <Link href="/" className="wordmark" aria-label="PLAN-IT home"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        </header>
        <main className="auth-main">
          <AuthForm
            google={googleIsConfigured()}
            next={next}
            startMode={query.mode === "signup" ? "signup" : "signin"}
            errorCode={typeof query.error === "string" ? query.error : ""}
          />
        </main>
      </div>
    </div>
  );
}
