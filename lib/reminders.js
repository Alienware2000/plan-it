// The reminders on the organizer's People tab. PLAN-IT has no way to reach
// people who are not looking at it (no email addresses, no installed app), so
// it does not pretend to: it writes the words, and the organizer sends them
// where the group already talks. Browser only.

import { copyText } from "./copy";
import { listNames } from "./people";

// The first thing a member has not done yet, or "" when they are caught up.
//   "join", "vote", "plan" (has not seen the plan) or "chat" (unread messages)
export function behindOn(progress, { trip, ideas }) {
  if (!progress.joined) return "join";
  if (ideas.length > 0 && progress.votes < ideas.length) return "vote";
  if (trip.planned_at && !progress.seenPlan) return "plan";
  if (!progress.readChat) return "chat";
  return "";
}

// The reminder for one person.
export function reminderFor(name, progress, { trip, ideas, link }) {
  const left = ideas.length - progress.votes;
  return {
    join: `Hey ${name}! We are planning ${trip.name} on PLAN-IT. Open the link, pick your name and add the places you want to go: ${link}`,
    vote: `Hey ${name}, ${left} ${left === 1 ? "idea" : "ideas"} for ${trip.name} still ${left === 1 ? "needs" : "need"} your vote. It takes a minute: ${link}#vote`,
    plan: `Hey ${name}, the plan for ${trip.name} is ready. Have a look and say if anything should change: ${link}#plan`,
    chat: `Hey ${name}, there are new messages about ${trip.name}: ${link}#chat`,
  }[behindOn(progress, { trip, ideas })] || "";
}

// One reminder for the whole group chat, naming who still has something to do.
// `rows` is [{ name, progress }]. Returns "" when everyone is caught up.
export function groupReminder(rows, { trip, ideas, link }) {
  const who = { join: [], vote: [], plan: [], chat: [] };
  for (const { name, progress } of rows) who[behindOn(progress, { trip, ideas })]?.push(name);
  // Unread messages alone are not worth a reminder to the whole group.
  const lines = [
    who.join.length > 0 && `${listNames(who.join)}: open the link and pick your name.`,
    who.vote.length > 0 && `${listNames(who.vote)}: a few ideas still need your vote.`,
    who.plan.length > 0 && `${listNames(who.plan)}: the plan is ready, have a look.`,
  ].filter(Boolean);
  if (lines.length === 0) return "";
  return [`Quick reminder for ${trip.name}:`, ...lines, link].join("\n");
}

// On a phone this opens the share menu, to pick the chat to send it to. On a
// laptop it copies the words. Returns "shared", "copied" or "" (cancelled).
export async function sendReminder(text) {
  const phone = window.matchMedia("(pointer: coarse)").matches;
  if (phone && navigator.share) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (problem) {
      if (problem.name === "AbortError") return "";
      // not allowed here: copy it instead
    }
  }
  return (await copyText(text, "Copy this reminder:")) ? "copied" : "";
}
