"use client";

// The trip page. It loads the trip, keeps it fresh, and shows one of four
// views: the Activity Bank (with the group chat), the chat alone on a phone,
// swipe-to-vote, or the plan.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CATEGORY_LABELS, organizerOf } from "@/lib/cards";
import ActivityCard from "./ActivityCard";
import Chat from "./Chat";
import Masonry from "./Masonry";
import Photo from "./Photo";
import { CalendarIcon, ChatIcon, CheckIcon, GridIcon, HeartIcon, LinkIcon } from "./Icons";
import { Avatar } from "./People";
import TripLink from "./TripLink";
import UpdateFromChat from "./UpdateFromChat";
import PlanView from "./PlanView";
import VoteDeck from "./VoteDeck";

const REFRESH_EVERY_MS = 2500;
const VIEWS = ["ideas", "chat", "vote", "plan"];

// "2027-05-14", "2027-05-18" -> "May 14 to 18, 2027"
function formatDates(start, end) {
  const a = new Date(`${start}T12:00:00`);
  const b = new Date(`${end}T12:00:00`);
  const month = (d) => d.toLocaleDateString("en-US", { month: "short" });
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const first = `${month(a)} ${a.getDate()}`;
  const last = sameMonth ? `${b.getDate()}` : `${month(b)} ${b.getDate()}`;
  return `${first} to ${last}, ${b.getFullYear()}`;
}

export default function TripApp({ tripId, checkoutUrl }) {
  const [data, setData] = useState(null);       // { trip, cards, messages }
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [me, setMe] = useState(null);
  const [askName, setAskName] = useState(false);
  const [sheet, setSheet] = useState(null); // "invite" or "import", when one is open
  const [view, setView] = useState("ideas");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("likes");
  const [newIds, setNewIds] = useState([]);     // cards that just arrived, shown highlighted
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState(false);
  const knownIds = useRef(null);
  const nextBar = useRef(null); // the "what to do next" bar, which fades as the page scrolls
  const changes = useRef(0); // goes up whenever this browser sends a vote

  // Load the trip, then again every few seconds so new cards and votes appear.
  const refresh = useCallback(async () => {
    try {
      const before = changes.current;
      const response = await fetch(`/api/trips/${tripId}`, { cache: "no-store" });
      if (response.status === 404) return setMissing(true);
      if (!response.ok) throw new Error();
      const fresh = await response.json();
      setOffline(false);
      // A vote was made here while this answer was on its way, so the answer
      // is already out of date. Skip it; the next refresh has the vote in it.
      if (before !== changes.current) return;
      setData(fresh);

      // Notice cards that were not there a moment ago.
      const ids = fresh.cards.map((card) => card.id);
      if (knownIds.current) {
        const arrived = fresh.cards.filter((card) => !knownIds.current.has(card.id));
        if (arrived.length > 0) {
          setNewIds((list) => [...list, ...arrived.map((card) => card.id)]);
          const who = arrived[0].suggested_by || "Someone";
          setToast(arrived.length === 1 ? `${who} added ${arrived[0].name}` : `${who} added ${arrived.length} ideas`);
          setTimeout(() => setToast(""), 4000);
          // Bring the new card into view so nobody has to hunt for it.
          setTimeout(() => document.getElementById(`card-${arrived[0].id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 80);
          setTimeout(() => setNewIds((list) => list.filter((id) => !arrived.some((card) => card.id === id))), 6000);
        }
      }
      knownIds.current = new Set(ids);
    } catch {
      setOffline(true);
    }
  }, [tripId]);

  useEffect(() => {
    refresh(); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Remember who is using this browser, and which view the link points to.
  // (This can only be read once the page is in the browser, hence the effect.)
  useEffect(() => {
    const saved = localStorage.getItem(`plan-it:${tripId}:me`);
    const fromLink = window.location.hash.slice(1);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (saved) setMe(saved);
    else setAskName(true);
    if (VIEWS.includes(fromLink)) setView(fromLink);
    /* eslint-enable react-hooks/set-state-in-effect */

    // Follow the link if its "#vote" part changes while the page is open.
    const onHashChange = () => {
      const target = window.location.hash.slice(1);
      if (VIEWS.includes(target)) setView(target);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [tripId]);

  // On a phone the "what to do next" bar fades and lifts away over the first
  // stretch of scrolling. On a laptop it stays put under the top bar (see the
  // CSS), so the page, the bar and the side panel never scroll at different speeds.
  useEffect(() => {
    const fade = () => {
      const gone = Math.min(1, window.scrollY / 56);
      if (!nextBar.current) return;
      nextBar.current.style.opacity = 1 - gone;
      nextBar.current.style.transform = `translateY(${gone * -8}px)`;
      nextBar.current.style.pointerEvents = gone > 0.6 ? "none" : "";
    };
    fade();
    window.addEventListener("scroll", fade, { passive: true });
    return () => window.removeEventListener("scroll", fade);
  });

  function chooseName(name) {
    localStorage.setItem(`plan-it:${tripId}:me`, name);
    setMe(name);
    setAskName(false);
    // A friend opening the trip for the first time is told what to do here.
    if (name !== organizerOf(data.trip) && !localStorage.getItem(`plan-it:${tripId}:welcomed`)) setSheet("welcome");
  }

  function closeWelcome() {
    localStorage.setItem(`plan-it:${tripId}:welcomed`, "yes");
    setSheet(null);
  }

  function go(nextView) {
    setView(nextView);
    window.history.replaceState(null, "", `#${nextView}`);
  }

  // liked: true = like, false = skip, null = take the vote back.
  async function vote(card, liked) {
    if (!me) return setAskName(true);
    // Show the change at once, then tell the server.
    setData((current) => ({
      ...current,
      cards: current.cards.map((c) =>
        c.id !== card.id
          ? c
          : {
              ...c,
              likes: liked === true ? [...c.likes.filter((n) => n !== me), me] : c.likes.filter((n) => n !== me),
              skips: liked === false ? [...c.skips.filter((n) => n !== me), me] : c.skips.filter((n) => n !== me),
            }
      ),
    }));
    changes.current += 1;
    try {
      await fetch(`/api/trips/${tripId}/votes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: card.id, member: me, liked }),
      });
    } catch {
      setOffline(true);
    }
    changes.current += 1;
  }

  function openCard(cardId) {
    setCategory("all");
    go("ideas");
    setNewIds((list) => [...list, cardId]);
    setTimeout(() => document.getElementById(`card-${cardId}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setNewIds((list) => list.filter((id) => id !== cardId)), 3000);
  }

  async function copyInvite() {
    await navigator.clipboard.writeText(`${window.location.origin}/t/${tripId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (missing) {
    return (
      <main className="lost">
        <h1>This trip link does not lead anywhere</h1>
        <p>Check the link with whoever sent it, or start a trip of your own.</p>
        <Link className="btn" href="/">Start a trip</Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="loading" role="status">
        <span className="dots"><i /><i /><i /></span>
        Opening the trip
      </main>
    );
  }

  const { trip, cards, messages } = data;
  const categories = [...new Set(cards.map((card) => card.category))];
  const visible = cards
    .filter((card) => category === "all" || card.category === category)
    .sort((a, b) =>
      sort === "likes"
        ? b.likes.length - a.likes.length || a.name.localeCompare(b.name)
        : new Date(b.created_at) - new Date(a.created_at)
    );
  // The three ideas the group likes most, shown above the grid.
  const mostWanted = [...cards]
    .filter((card) => card.likes.length > 0)
    .sort((a, b) => b.likes.length - a.likes.length || a.name.localeCompare(b.name))
    .slice(0, 3);
  // Those three are not shown a second time in the grid below.
  const showWanted = mostWanted.length === 3;
  const inGrid = showWanted ? visible.filter((card) => !mostWanted.includes(card)) : visible;
  const toVote = me ? cards.filter((card) => !card.likes.includes(me) && !card.skips.includes(me)).length : 0;

  // Two roles. The organizer runs the trip: imports the chat, invites friends,
  // makes and changes the plan. Everyone else adds ideas, votes and looks.
  const organizer = organizerOf(trip);
  const isOrganizer = me === organizer;

  // One line that says what this person should do next: { text, label, view }.
  const voted = trip.members.filter((name) => cards.some((card) => card.likes.includes(name) || card.skips.includes(name))).length;
  let next = null;
  if (me && cards.length === 0) {
    next = { text: isOrganizer ? "Start by adding ideas, or import your group chat." : "No ideas yet. Add the first one.", label: "Add an idea", view: "chat" };
  } else if (me && isOrganizer && (trip.suggestions || []).length > 0) {
    const count = trip.suggestions.length;
    next = { text: `${count} suggested ${count === 1 ? "change" : "changes"} from the group to look at.`, label: "Open the plan", view: "plan" };
  } else if (me && toVote > 0) {
    next = { text: `You have ${toVote} ${toVote === 1 ? "idea" : "ideas"} left to vote on.`, label: "Vote", view: "vote" };
  } else if (me && !trip.planned_at) {
    next = isOrganizer
      ? { text: `${voted} of ${trip.members.length} have voted. You can make the plan now.`, label: "Make the plan", view: "plan" }
      : { text: `You have voted on everything. ${organizer} makes the plan next.`, label: null, view: null };
  } else if (me) {
    next = isOrganizer
      ? { text: "The plan is made. Adjust it, then share it with the group.", label: "Open the plan", view: "plan" }
      : { text: `${organizer} made the plan.`, label: "See the plan", view: "plan" };
  }

  return (
    <div className={`trip view-${view}${next ? " has-next" : ""}`}>
      <header className="top">
        <Link href="/" className="wordmark" aria-label="PLAN-IT home"><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        <div className="top-trip">
          <strong>{trip.name}</strong>
          <span>{trip.destination}, {formatDates(trip.start_date, trip.end_date)}</span>
        </div>
        <nav className="tabs" aria-label="Trip views">
          <button className={view === "chat" ? "tab tab-chat on" : "tab tab-chat"} onClick={() => go("chat")}>
            <ChatIcon size={20} /><span>Add</span>
          </button>
          <button className={view === "ideas" ? "tab on" : "tab"} onClick={() => go("ideas")}>
            <GridIcon size={20} /><span>Ideas</span>
          </button>
          <button className={view === "vote" ? "tab on" : "tab"} onClick={() => go("vote")}>
            <HeartIcon size={20} /><span>Vote</span>
            {toVote > 0 && <b className="badge">{toVote}</b>}
          </button>
          <button className={view === "plan" ? "tab on" : "tab"} onClick={() => go("plan")}>
            {isOrganizer && (trip.suggestions || []).length > 0 && <b className="badge" title="Suggestions waiting for you">{trip.suggestions.length}</b>}
            <CalendarIcon size={20} /><span>Plan</span>
          </button>
        </nav>
        <div className="top-people">
          {isOrganizer && (
            <button className="btn-quiet invite" onClick={() => setSheet("invite")}>
              <LinkIcon size={16} /><span>Invite friends</span>
            </button>
          )}
          <button className="me" onClick={() => setAskName(true)} aria-label={me ? `You are ${me}. Switch person` : "Pick your name"}>
            {me ? <Avatar members={trip.members} name={me} size={30} /> : <span className="avatar avatar-none">?</span>}
            <span>{me || "Who are you?"}</span>
          </button>
        </div>
      </header>

      {offline && <p className="offline" role="status">Reconnecting. Your trip will catch up in a moment.</p>}

      {next && (
        <div className="next" role="status" ref={nextBar}>
          <span className="next-role">{isOrganizer ? "You are the organizer" : `${organizer} is the organizer`}</span>
          <span className="next-text">{next.text}</span>
          {next.label && next.view !== view && <button className="btn-quiet" onClick={() => go(next.view)}>{next.label}</button>}
        </div>
      )}

      <div className="stage">
        <main className="bank">
          <div className="bank-head">
            <div>
              <h1>Activity Bank</h1>
              <p>
                {cards.length === 0
                  ? "Every idea the group sends lands here as a card."
                  : `${cards.length} ${cards.length === 1 ? "idea" : "ideas"} from ${trip.members.length} ${trip.members.length === 1 ? "person" : "people"}`}
              </p>
            </div>
            <div className="bank-people">
              {trip.members.map((name) => <Avatar members={trip.members} key={name} name={name} size={30} />)}
            </div>
          </div>

          {showWanted && (
            <section className="wanted" aria-label="Most wanted">
              <h2 className="eyebrow">Most wanted</h2>
              <div className="wanted-row">
                {mostWanted.map((card) => (
                  <article key={card.id} className="wanted-item" id={`card-${card.id}`}>
                    <Photo card={card} />
                    <div className="wanted-text">
                      <strong>{card.name}</strong>
                      <span>{card.area}</span>
                    </div>
                    <button
                      className={card.likes.includes(me) ? "like like-on" : "like"}
                      onClick={() => vote(card, card.likes.includes(me) ? null : true)}
                      aria-pressed={card.likes.includes(me)}
                      aria-label={card.likes.includes(me) ? `Remove your like from ${card.name}` : `Like ${card.name}`}
                    >
                      {card.likes.length}
                      <HeartIcon size={20} filled={card.likes.includes(me)} />
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}

          {cards.length > 0 && (
            <div className="filters">
              <div className="chips" role="group" aria-label="Filter by type">
                <button className={category === "all" ? "chip on" : "chip"} onClick={() => setCategory("all")}>All</button>
                {categories.map((key) => (
                  <button key={key} className={category === key ? "chip on" : "chip"} onClick={() => setCategory(key)}>
                    {CATEGORY_LABELS[key]}
                  </button>
                ))}
              </div>
              <label className="sort">
                Sort by
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="likes">Most liked</option>
                  <option value="new">Newest</option>
                </select>
              </label>
            </div>
          )}

          {cards.length === 0 ? (
            <div className="bank-empty">
              <h2>Nothing here yet</h2>
              <p>Add a place name or a screenshot to start the pile. Then send the trip link to your friends so they can add theirs.</p>
              <button className="btn show-phone" onClick={() => go("chat")}>Add an idea</button>
              <button className="btn-quiet" onClick={copyInvite}><LinkIcon size={18} /> {copied ? "Copied" : "Copy the trip link"}</button>
            </div>
          ) : (
            <Masonry>
              {inGrid.map((card) => (
                <ActivityCard key={card.id} card={card} members={trip.members} me={me}
                  isNew={newIds.includes(card.id)} onToggleLike={(c) => vote(c, c.likes.includes(me) ? null : true)} />
              ))}
            </Masonry>
          )}
        </main>

        <aside className="side">
          <Chat trip={trip} cards={cards} messages={messages} me={me} open={view === "chat"} onSent={refresh} onOpenCard={openCard} onImport={isOrganizer ? () => setSheet("import") : undefined} />
        </aside>

        <main className="voting">
          <VoteDeck trip={trip} cards={cards} me={me} onVote={vote} onDone={() => go("ideas")} />
        </main>

        <main className="planning">
          <PlanView trip={trip} cards={cards} me={me} checkoutUrl={checkoutUrl} onChanged={refresh} onOpenVote={() => go("vote")} />
        </main>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      {sheet === "invite" && (
        <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && setSheet(null)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="invite-title">
            <h2 id="invite-title">Invite friends</h2>
            <TripLink tripId={tripId} />
            <button className="btn-text" onClick={() => setSheet(null)}>Done</button>
          </div>
        </div>
      )}

      {sheet === "welcome" && (
        <div className="sheet-back" onClick={(e) => e.target === e.currentTarget && closeWelcome()}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
            <h2 id="welcome-title">Welcome, {me}</h2>
            <p>{organizer} is planning {trip.name} and wants your input. Here is your part:</p>
            <ol className="welcome-steps">
              <li><b>Add ideas.</b> Type a place, paste a link or drop a screenshot.</li>
              <li><b>Vote.</b> Like or pass on what the others added.</li>
              <li><b>See the plan.</b> {organizer} turns the most liked ideas into a day-by-day plan you can look at here.</li>
            </ol>
            <button className="btn btn-big" onClick={() => { closeWelcome(); go(toVote > 0 ? "vote" : "ideas"); }}>
              {toVote > 0 ? `Vote on ${toVote} ${toVote === 1 ? "idea" : "ideas"}` : "Got it"}
            </button>
          </div>
        </div>
      )}

      {sheet === "import" && <UpdateFromChat tripId={tripId} onClose={() => { setSheet(null); refresh(); }} />}

      {askName && (
        <div className="sheet-back">
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="who-title">
            <h2 id="who-title">Who are you?</h2>
            <p>Pick your name so the group knows whose ideas and votes are whose.</p>
            <div className="who">
              {trip.members.map((name) => (
                <button key={name} className={name === me ? "who-btn on" : "who-btn"} onClick={() => chooseName(name)}>
                  <Avatar members={trip.members} name={name} size={36} />
                  {name}
                  {name === organizer && <small>Organizer</small>}
                </button>
              ))}
            </div>
            {me && <button className="btn-text" onClick={() => setAskName(false)}>Stay as {me}</button>}
          </div>
        </div>
      )}
    </div>
  );
}
