"use client";

// "Sign out", on the "Your trips" page. Afterwards it goes to the home page.

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      // Go home, and have the pages drawn again now that nobody is signed in.
      router.push("/");
      router.refresh();
    }
  }

  return <button className="btn-quiet" onClick={signOut} disabled={busy}>{busy ? "Signing out" : "Sign out"}</button>;
}
