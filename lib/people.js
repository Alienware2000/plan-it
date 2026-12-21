// Small helpers for showing the people on a trip.

// "Maya and Jordan", "Maya, Jordan and Sarah"
export function listNames(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// ---------- who has seen what ----------
// `activity` is the trip's map of member name to what they have done:
//   { "Maya": { joined_at, last_seen_at, plan_seen_at, chat_read_at } }
// A member who is not in it has not opened the trip link yet.

// Who has read a chat message, for "Seen by Maya and Jordan": every member
// other than the sender who had the group chat open after it was sent.
export function seenBy(message, activity, members) {
  const sent = new Date(message.created_at).getTime();
  return members.filter((name) => {
    const read = activity?.[name]?.chat_read_at;
    return name !== message.sender && read && new Date(read).getTime() >= sent;
  });
}

// One member's progress, for the organizer's People view:
//   { joined, votes, votedAll, seenPlan, readChat }
//   votes     how many ideas they have voted on (out of ideas.length)
//   seenPlan  they looked at the plan after it was last made or changed
//   readChat  they have had the chat open since the latest message from someone else
// `ideas` are the trip's idea cards (with likes and skips).
export function memberProgress(name, { trip, ideas, messages, activity }) {
  const mine = activity?.[name] || null;
  const votes = ideas.filter((card) => card.likes.includes(name) || card.skips.includes(name)).length;
  const planAt = trip.last_change?.at || trip.planned_at || null;
  const others = (messages || []).filter((message) => message.sender !== name);
  const latest = others.length > 0 ? others[others.length - 1].created_at : null;
  const after = (when, mark) => Boolean(when) && (!mark || new Date(when).getTime() >= new Date(mark).getTime());
  return {
    joined: Boolean(mine),
    votes,
    votedAll: ideas.length > 0 && votes === ideas.length,
    seenPlan: Boolean(trip.planned_at) && after(mine?.plan_seen_at, planAt),
    readChat: latest ? after(mine?.chat_read_at, latest) : true,
  };
}
