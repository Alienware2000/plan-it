// GET /api/auth/me  who is signed in on this browser.
// Answers { account: { id, email, name } } or { account: null }, and whether
// "Continue with Google" is set up on this site.

import { getAccount, googleIsConfigured } from "@/lib/auth";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ account: await getAccount(), google: googleIsConfigured() });
}
