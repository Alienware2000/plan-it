"use client";

// The trip page. It loads the trip, keeps it fresh, and shows one view at a
// time: the Activity Bank (with the group chat beside it on a laptop), the
// group chat alone on a phone, swipe-to-vote, the plan, and for the
// organizer a People view of who has done what.

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CATEGORY_LABELS, isIdea, organizerOf } from "@/lib/cards";
import { SHOW_DAY_EVENT, suggestionLine } from "@/lib/suggestions";
import { formatDates } from "@/lib/trip-dates";
import ActivityCard from "./ActivityCard";
import Chat from "./Chat";
import IdeaDetails from "./IdeaDetails";
import Masonry from "./Masonry";
import Photo from "./Photo";
import { CalendarIcon, ChatIcon, GridIcon, HeartIcon, LinkIcon, PeopleIcon } from "./Icons";
import { Avatar } from "./People";
import PeopleView from "./PeopleView";
import TripLink from "./TripLink";
import UpdateFromChat from "./UpdateFromChat";
import PlanView from "./PlanView";
import VoteDeck from "./VoteDeck";
import WhoAreYou from "./WhoAreYou";
import { copyText } from "@/lib/copy";
import { forgetTrip, rememberTrip } from "@/lib/recent";

const REFRESH_EVERY_MS = 2500;
const SEEN_EVERY_MS = 30000;   // how often this browser says "still here" (see the seen route)
// The cards with one vote put on them. liked: true, false, or null (no vote).
function withVote(cards, { cardId, member, liked }) {
  const others = (names) => names.filter((name) => name !== member);
  return cards.map((card) => card.id !== cardId ? card : {
    ...card,
    likes: liked === true ? [...others(card.likes), member] : others(card.likes),
    skips: liked === false ? [...others(card.skips), member] : others(card.skips),
  });
}

const VIEWS = ["ideas", "chat", "vote", "plan", "people"];

// The ways to sort the bank, and the "your votes" filter.
const SORTS = [["likes", "Most liked"], ["new", "Newest"], ["name", "A to Z"]];
const SHOWS = [["all", "All ideas"], ["todo", "Not voted yet"], ["liked", "You are into"], ["passed", "You passed"]];

// A small "back" arrow, drawn like the icons in Icons.js.
function BackIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </svg>
  );
}

export default function TripApp({ tripId, checkoutUrl }) {
  const [data, setData] = useState(null);       // { trip, cards, messages, activity, you } (see app/api/trips/[tripId]/route.js)
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [savedName, setSavedName] = useState(null); // the name this browser remembers for the trip
  const [asFriend, setAsFriend] = useState(false);  // the organizer chose to look as a friend (this visit only)
  const [wide, setWide] = useState(false);          // a laptop-sized screen: the group chat sits beside the bank
  const [askName, setAskName] = useState(false);
  const [sheet, setSheet] = useState(null); // "invite" or "import", when one is open
  const [view, setView] = useState("ideas");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("likes");
  const [show, setShow] = useState("all");      // which of your votes to show: all, todo, liked, passed
  const [detail, setDetail] = useState(null);   // the id of the idea whose details are open
  const [newIds, setNewIds] = useState([]);     // cards that just arrived, shown highlighted
  const [toast, setToast] = useState("");
  const [copied, setCopied] = useState(false);
  const knownIds = useRef(null);
  const changes = useRef(0); // goes up whenever this browser sends a vote

  // Who is using this browser. The server says whether they proved to be the
  // organizer (see lib/organizer.js). If so they are the organizer, whatever
  // name the browser remembered before. They can still look at the trip as a
  // friend by picking that name: that lasts one visit.
  const runsTrip = Boolean(data?.you?.isOrganizer);
  const ownerName = data ? organizerOf(data.trip) : null;
  // The remembered name is no good when it is not on the trip, or when it is
  // the organizer's and this is not the organizer. Then we ask again.
  const nameRefused = Boolean(data && savedName && !runsTrip
    && (!data.trip.members.includes(savedName) || (data.you.locked && savedName === ownerName)));
  const me = runsTrip && ownerName && !asFriend ? ownerName : nameRefused ? null : savedName;
  const meNow = useRef(null); // the same name, for the refresh below
  useEffect(() => { meNow.current = me; }, [me]);

  // Load the trip, then again every few seconds so new cards and votes appear.
  const [build, setBuild] = useState(null);       // the version of the app this page was opened with
  const unsent = useRef(new Map()); // votes on their way to the server: card id -> { cardId, member, liked, failed }

  // Sends one vote. Without a connection it is kept, and sent again after the
  // next refresh that works.
  const sendVote = useCallback(async (one) => {
    one.failed = false;
    try {
      const response = await fetch(`/api/trips/${tripId}/votes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: one.cardId, member: one.member, liked: one.liked }),
      });
      if (response.status >= 500) throw new Error();
      if (unsent.current.get(one.cardId) === one) unsent.current.delete(one.cardId);
      if (!response.ok) {
        setToast("That vote was not saved");
        setTimeout(() => setToast(""), 4000);
      }
    } catch {
      one.failed = true;
      setOffline(true);
    }
  }, [tripId]);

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
      // Votes that did not get through yet stay on the screen, and are sent again.
      const waiting = [...unsent.current.values()];
      setData({ ...fresh, cards: waiting.reduce(withVote, fresh.cards) });
      waiting.forEach((one) => { if (one.failed) sendVote(one); });
      setBuild((first) => first ?? fresh.build);

      // Notice ideas that were not there a moment ago. (Events, stays, flights
      // and duplicates are added on the plan and are not announced here.)
      const freshIdeas = fresh.cards.filter(isIdea);
      const ids = freshIdeas.map((card) => card.id);
      if (knownIds.current) {
        const arrived = freshIdeas.filter((card) => !knownIds.current.has(card.id));
        // Your own ideas are not announced to you: the chat already shows them.
        const mine = arrived.every((card) => card.suggested_by === meNow.current);
        if (arrived.length > 0 && mine) setNewIds((list) => [...list, ...arrived.map((card) => card.id)]);
        else if (arrived.length > 0) {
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
  }, [tripId, sendVote]);

  useEffect(() => {
    refresh(); // eslint-disable-line react-hooks/set-state-in-effect
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Remember this trip on this device, so the home page can lead back to it.
  const tripName = data?.trip.name;
  useEffect(() => {
    if (missing) forgetTrip(tripId);
    else if (tripName) rememberTrip({ id: tripId, name: tripName });
  }, [missing, tripId, tripName]);

  // Remember who is using this browser, and which view the link points to.
  // (This can only be read once the page is in the browser, hence the effect.)
  useEffect(() => {
    const saved = localStorage.getItem(`plan-it:${tripId}:me`);
    const fromLink = window.location.hash.slice(1);
    /* eslint-disable react-hooks/set-state-in-effect */
    if (saved) setSavedName(saved);
    else setAskName(true);
    if (VIEWS.includes(fromLink)) setView(fromLink);
    /* eslint-enable react-hooks/set-state-in-effect */

    // Follow the link if its "#vote" part changes while the page is open.
    const onHashChange = () => {
      const target = window.location.hash.slice(1);
      if (VIEWS.includes(target)) setView(target);
      else if (!target) setView("ideas"); // back at the page as it was opened
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [tripId]);

  // The organizer is never asked "Who are you?" on their own trip, and this
  // browser remembers them as the organizer from now on.
  useEffect(() => {
    if (!runsTrip || !ownerName || asFriend) return;
    localStorage.setItem(`plan-it:${tripId}:me`, ownerName);
    /* eslint-disable react-hooks/set-state-in-effect */
    setSavedName(ownerName);
    setAskName(false);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [runsTrip, ownerName, asFriend, tripId]);

  // Is this a laptop-sized screen? There the group chat sits beside the bank
  // and there is no "Add" tab, so the chat view is shown as the Ideas tab.
  useEffect(() => {
    const laptop = window.matchMedia("(min-width: 900px)");
    const check = () => setWide(laptop.matches);
    check();
    laptop.addEventListener("change", check);
    return () => laptop.removeEventListener("change", check);
  }, []);

  // Tell the trip this member is here, and what they are looking at: the plan
  // (on the Plan tab) or the group chat (the chat tab on a phone, or beside
  // the bank on a laptop). The organizer's People view and the chat's
  // "Seen by" lines are built from this. It is sent when a name is picked,
  // when the view changes, when a new message or plan change arrives, and
  // every half minute while the page is open.
  const lastMessageId = data?.messages.length ? data.messages[data.messages.length - 1].id : null;
  const planMark = data?.trip.last_change?.id || data?.trip.planned_at || null;
  const isMember = Boolean(me && data?.trip.members.includes(me));
  // The organizer looking as a friend is not that friend being here.
  const lookingAsFriend = runsTrip && asFriend;
  useEffect(() => {
    if (!isMember || lookingAsFriend) return;
    const tell = () => {
      if (document.hidden) return;
      const wide = window.matchMedia("(min-width: 900px)").matches;
      const chatOnScreen = view === "chat" || (wide && view === "ideas");
      fetch(`/api/trips/${tripId}/seen`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member: me, plan: view === "plan", chat: chatOnScreen }),
      }).catch(() => {}); // the next one will get through
    };
    tell();
    const timer = setInterval(tell, SEEN_EVERY_MS);
    document.addEventListener("visibilitychange", tell);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tell);
    };
  }, [tripId, me, isMember, lookingAsFriend, view, lastMessageId, planMark]);

  // On a phone the on-screen keyboard covers the bottom of the page. This
  // keeps "--phone-vh" equal to the height that can really be seen, so the
  // chat ends exactly above the keyboard and the message box is never
  // covered (see "phone layout" in app/styles/people.css).
  //
  // iPhone Safari also slides the whole page up when the keyboard opens,
  // which would push the tabs and the chat off the top of the screen. So
  // while the keyboard is up on the chat, the page is held at its top.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      document.documentElement.style.setProperty("--phone-vh", `${Math.round(viewport.height)}px`);
      // The keyboard is up when much less than the full page height can be
      // seen. (Zooming in with two fingers also shows less, so that is ruled out.)
      const keyboardUp = viewport.scale < 1.05 && viewport.height < document.documentElement.clientHeight - 120;
      if (keyboardUp && window.scrollY !== 0 && document.querySelector(".view-chat")) window.scrollTo(0, 0);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    window.addEventListener("scroll", fit, { passive: true });
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      window.removeEventListener("scroll", fit);
      document.documentElement.style.removeProperty("--phone-vh");
    };
  }, []);

  function chooseName(name) {
    setAskName(false);
    if (runsTrip) {
      // The organizer looking at the trip as a friend. It is not
      // saved, so the next visit starts as the organizer again.
      setAsFriend(name !== ownerName);
      setSavedName(name);
      return;
    }
    localStorage.setItem(`plan-it:${tripId}:me`, name);
    setSavedName(name);
    // A friend opening the trip for the first time is told what to do here.
    if (name !== organizerOf(data.trip) && !localStorage.getItem(`plan-it:${tripId}:welcomed`)) setSheet("welcome");
  }

  function closeWelcome() {
    localStorage.setItem(`plan-it:${tripId}:welcomed`, "yes");
    setSheet(null);
  }

  function go(nextView) {
    // A different tab starts at its top, not wherever the last one was scrolled to.
    // The phone's Back button then goes to the last tab, not out of the trip.
    if (nextView !== view) {
      window.scrollTo(0, 0);
      window.history.pushState(null, "", `#${nextView}`);
    }
    setView(nextView);
    // The app was updated while this page stayed open: a change of tab is a
    // quiet moment to load the new version, so nobody keeps using the old one.
    if (build && data.build && data.build !== build) return window.location.reload();
    // On a laptop the chat is already on screen, so "Add an idea" puts the
    // cursor in its message box.
    if (nextView === "chat" && wide) document.querySelector(".composer textarea")?.focus();
  }

  // liked: true = like, false = skip, null = take the vote back.
  async function vote(card, liked) {
    if (!me) return setAskName(true);
    // Show the change at once, then tell the server.
    const one = { cardId: card.id, member: me, liked };
    unsent.current.set(card.id, one);
    setData((current) => ({ ...current, cards: withVote(current.cards, one) }));
    changes.current += 1;
    await sendVote(one);
    changes.current += 1;
  }

  // Jumps to the plan and asks it to show the day a suggestion is about
  // (PlanView listens for this event and brings the ghost block into view).
  function showSuggestion(line) {
    go("plan");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent(SHOW_DAY_EVENT, { detail: { dayIndex: line.dayIndex, suggestionId: line.id } }));
    }, 80);
  }

  async function copyInvite() {
    if (!(await copyText(`${window.location.origin}/t/${tripId}`))) return;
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

  const { trip, messages, activity = {} } = data;
  // `allCards` is everything on the trip and goes to the plan. `cards` is
  // only the ideas: what the Activity Bank, the vote deck and the counts on
  // this page are about. Custom events, stays, flights and duplicates of a
  // stop live on the plan alone, so they are left out of `cards`.
  const allCards = data.cards;
  const cards = allCards.filter(isIdea);
  const ideaPeople = new Set(cards.map((card) => card.suggested_by).filter(Boolean)).size || 1; // how many people sent ideas
  const categories = [...new Set(cards.map((card) => card.category))];
  // The grid always holds every idea, voted on or not, including the three
  // in "Most wanted". The filters and the sorting work over all of them.
  const myVote = (card) => (card.likes.includes(me) ? "liked" : card.skips.includes(me) ? "passed" : "todo");
  const needAddress = cards.filter((card) => card.lat == null);
  const visible = cards
    .filter((card) => category === "all" || card.category === category)
    .filter((card) => show === "all" || myVote(card) === show)
    .sort((a, b) =>
      sort === "likes" ? b.likes.length - a.likes.length || a.name.localeCompare(b.name)
        : sort === "name" ? a.name.localeCompare(b.name)
        : new Date(b.created_at) - new Date(a.created_at)
    );
  // The three ideas the group likes most, shown above the grid.
  const mostWanted = [...cards]
    .filter((card) => card.likes.length > 0)
    .sort((a, b) => b.likes.length - a.likes.length || a.name.localeCompare(b.name))
    .slice(0, 3);
  const showWanted = mostWanted.length === 3;
  const detailCard = detail ? cards.find((card) => card.id === detail) : null;
  const toVote = me ? cards.filter((card) => !card.likes.includes(me) && !card.skips.includes(me)).length : 0;

  // Two roles. The organizer runs the trip: imports the chat, invites friends,
  // makes and changes the plan. Everyone else adds ideas, votes and looks.
  const organizer = organizerOf(trip);
  const isOrganizer = me === organizer;
  // Only the organizer has the People view. Anyone else who follows a
  // "#people" link sees the bank.
  // On a laptop a "#chat" link shows the bank with the chat beside it, and
  // Ideas is the current tab.
  let shownView = view === "people" && !isOrganizer ? "ideas" : view;
  if (wide && shownView === "chat") shownView = "ideas";
  // Not asked "Who are you?" when the organizer is about to be set (above).
  const askingName = (askName || nameRefused) && !(runsTrip && !asFriend && savedName !== ownerName);
  // On a locked trip only the organizer can be the organizer.
  const pickable = data.you?.locked && !runsTrip ? trip.members.filter((name) => name !== organizer) : trip.members;

  // One line that says what this person should do next: { text, short, label, view }.
  // `short` is the same thing in fewer words: a phone has room for one line.
  const voted = trip.members.filter((name) => cards.some((card) => card.likes.includes(name) || card.skips.includes(name))).length;
  // A suggested change comes first and is spelled out: who suggested what,
  // and tapping it jumps to that day on the calendar.
  const suggestion = suggestionLine(trip, me, organizer);
  let next = null;
  if (runsTrip && asFriend) {
    // The organizer is looking as a friend: say so, with the way back.
    next = { text: `You are looking at this trip as ${me}.`, short: `Looking as ${me}.`, label: `Back to ${organizer}`, back: true };
  } else if (me && cards.length === 0) {
    next = isOrganizer
      ? { text: "Start by adding ideas, or import your group chat.", short: "Add ideas or import your chat.", label: "Add an idea", view: "chat" }
      : { text: "No ideas yet. Add the first one.", label: "Add an idea", view: "chat" };
  } else if (suggestion) {
    const more = suggestion.count > 1 ? ` (${suggestion.count} waiting)` : "";
    // The button already says "See it", so the phone's one line leaves that sentence out.
    next = { text: `${suggestion.text}${more}`, short: `${suggestion.text.replace(/\s*See it on the calendar\.$/, "")}${more}`, label: "See it", suggestion };
  } else if (me && toVote > 0) {
    next = { text: `You have ${toVote} ${toVote === 1 ? "idea" : "ideas"} left to vote on.`, short: `${toVote} ${toVote === 1 ? "idea" : "ideas"} left to vote on.`, label: "Vote", view: "vote" };
  } else if (me && !trip.planned_at) {
    next = isOrganizer
      ? { text: `${voted} of ${trip.members.length} have voted. You can make the plan now.`, short: `${voted} of ${trip.members.length} have voted.`, label: "Make the plan", view: "plan" }
      : { text: `You have voted on everything. ${organizer} makes the plan next.`, short: `You are done voting. ${organizer} makes the plan next.`, label: null, view: null };
  } else if (me) {
    next = isOrganizer
      ? { text: "The plan is made. Adjust it, then share it with the group.", short: "The plan is made.", label: "Open the plan", view: "plan" }
      : { text: `${organizer} made the plan.`, label: "See the plan", view: "plan" };
  }

  // What tapping the next-step line (or its button) does.
  const doNext = !next ? null
    : next.back ? () => chooseName(organizer)
    : next.suggestion ? () => showSuggestion(next.suggestion)
    : next.view && next.view !== shownView ? () => go(next.view)
    : null;

  // The words of the line: all of them on a laptop, the short form on a phone.
  const nextWords = next && (
    <>
      <span className="phone-next-full">{next.text}</span>
      <span className="phone-next-short">{next.short || next.text}</span>
    </>
  );

  return (
    <div className={`trip view-${shownView}${next ? " has-next" : ""}`}>
      <header className="top">
        <Link href={data.you?.account ? "/trips" : "/"} className="wordmark" aria-label={data.you?.account ? "Your trips" : "PLAN-IT home"}><img src="/logo.png" alt="" width="32" height="32" /><span>plan-it</span></Link>
        {/* On a phone there is no room for the wordmark, so a signed-in organizer
            gets a small arrow back to "Your trips" instead. */}
        {data.you?.account && (
          <Link href="/trips" className="phone-back" aria-label="Back to your trips"><BackIcon /></Link>
        )}
        <div className="top-trip">
          <strong>{trip.name}</strong>
          <span>{trip.destination}, {formatDates(trip.start_date, trip.end_date)}</span>
        </div>
        {/* On a phone these tabs sit in the top band, under the trip's name, so
            nothing floats over the bottom of the screen (see people.css). */}
        <nav className="tabs" aria-label="Trip views">
          <button className={shownView === "chat" ? "tab tab-chat on" : "tab tab-chat"} onClick={() => go("chat")} aria-current={shownView === "chat" ? "page" : undefined}>
            <ChatIcon size={20} /><span>Add</span>
          </button>
          <button className={shownView === "ideas" ? "tab on" : "tab"} onClick={() => go("ideas")} aria-current={shownView === "ideas" ? "page" : undefined}>
            <GridIcon size={20} /><span>Ideas</span>
          </button>
          <button className={shownView === "vote" ? "tab on" : "tab"} onClick={() => go("vote")} aria-current={shownView === "vote" ? "page" : undefined}>
            <HeartIcon size={20} /><span>Vote</span>
            {toVote > 0 && <b className="badge">{toVote}</b>}
          </button>
          <button className={shownView === "plan" ? "tab on" : "tab"} onClick={() => go("plan")} aria-current={shownView === "plan" ? "page" : undefined}>
            <CalendarIcon size={20} /><span>Plan</span>
            {isOrganizer && (trip.suggestions || []).length > 0 && <b className="badge" title="Suggestions waiting for you">{trip.suggestions.length}</b>}
          </button>
          {isOrganizer && (
            <button className={shownView === "people" ? "tab on" : "tab"} onClick={() => go("people")} aria-current={shownView === "people" ? "page" : undefined}>
              <PeopleIcon size={20} /><span>People</span>
            </button>
          )}
        </nav>
        <div className="top-people">
          {isOrganizer && (
            <button className="btn-quiet invite" onClick={() => setSheet("invite")}>
              <LinkIcon size={16} /><span>Invite<em> friends</em></span>
            </button>
          )}
          <button className="me" onClick={() => setAskName(true)} aria-label={me ? `You are ${me}. Switch person` : "Pick your name"}>
            {me ? <Avatar members={trip.members} name={me} size={30} /> : <span className="avatar avatar-none">?</span>}
            <span>{me || "Who are you?"}</span>
          </button>
        </div>
      </header>

      {offline && <p className="offline" role="status">Reconnecting. Your trip will catch up in a moment.</p>}

      {/* One line that says what to do next. On a laptop it is a bar under the
          top band; on a phone it is one slim line of text above the page. */}
      {next && (
        <div className="next" role="status">
          <span className="next-role">{isOrganizer ? "You are the organizer" : `${organizer} is the organizer`}</span>
          {doNext
            ? <button className="next-text next-go" onClick={doNext} title={next.text}>{nextWords}</button>
            : <span className="next-text" title={next.text}>{nextWords}</span>}
          {next.label && doNext && <button className="btn-quiet" onClick={doNext}>{next.label}</button>}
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
                  : `${cards.length} ${cards.length === 1 ? "idea" : "ideas"} from ${ideaPeople} ${ideaPeople === 1 ? "person" : "people"}`}
              </p>
            </div>
            <div className="bank-people">
              {trip.members.slice(0, trip.members.length > 6 ? 5 : 6).map((name) => <Avatar members={trip.members} key={name} name={name} size={30} />)}
              {trip.members.length > 6 && <span className="bank-more" title={trip.members.slice(5).join(", ")}>+{trip.members.length - 5}</span>}
            </div>
          </div>

          {showWanted && (
            <section className="wanted" aria-label="Most wanted">
              <h2 className="eyebrow">Most wanted</h2>
              <div className="wanted-row">
                {mostWanted.map((card) => (
                  <article key={card.id} className="wanted-item">
                    <Photo card={card} />
                    <div className="wanted-text">
                      <strong>{card.name}</strong>
                      <span>{card.area}</span>
                    </div>
                    {/* The whole picture opens the details; the heart on top of it still likes. */}
                    <button className="wanted-open" onClick={() => setDetail(card.id)} aria-label={`${card.name}. Open the details`} />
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
                <button className={category === "all" ? "chip on" : "chip"} aria-pressed={category === "all"} onClick={() => setCategory("all")}>All</button>
                {categories.map((key) => (
                  <button key={key} className={category === key ? "chip on" : "chip"} aria-pressed={category === key} onClick={() => setCategory(key)}>
                    {CATEGORY_LABELS[key]}
                  </button>
                ))}
              </div>
              <div className="bank-tools">
                <label className="sort">
                  Show
                  <select value={show} onChange={(e) => setShow(e.target.value)}>
                    {SHOWS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
                <label className="sort">
                  Sort by
                  <select value={sort} onChange={(e) => setSort(e.target.value)}>
                    {SORTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                </label>
              </div>
            </div>
          )}

          {cards.length === 0 ? (
            <div className="bank-empty">
              <h2>Nothing here yet</h2>
              <p>Add a place name or a screenshot to start the pile. Then send the trip link to your friends so they can add theirs.</p>
              <button className="btn show-phone" onClick={() => go("chat")}>Add an idea</button>
              <button className="btn-quiet" onClick={copyInvite}><LinkIcon size={18} /> {copied ? "Copied" : "Copy the trip link"}</button>
            </div>
          ) : visible.length === 0 ? (
            <div className="bank-none">
              <p>No ideas match these filters.</p>
              <button className="btn-quiet" onClick={() => { setCategory("all"); setShow("all"); }}>Show all {cards.length} ideas</button>
            </div>
          ) : (
            <>
              <p className="bank-count" role="status">
                {visible.length === cards.length ? `All ${cards.length} ${cards.length === 1 ? "idea" : "ideas"}` : `${visible.length} of ${cards.length} ideas`}
              </p>
              {me && needAddress.length > 0 && (
                <button type="button" className="lock-warning lock-warning-top" onClick={() => setDetail(needAddress[0].id)}>
                  <b>{needAddress.length === 1 ? `${needAddress[0].name} has no address.` : `${needAddress.length} ideas have no address.`}</b> {needAddress.length === 1 ? "It" : "They"} will not show on the map until somebody adds one. <u>Add it now</u>
                </button>
              )}
              <Masonry>
                {visible.map((card) => (
                  <ActivityCard key={card.id} card={card} members={trip.members} me={me}
                    isNew={newIds.includes(card.id)} onOpen={(c) => setDetail(c.id)}
                    onToggleLike={(c) => vote(c, c.likes.includes(me) ? null : true)} />
                ))}
              </Masonry>
            </>
          )}
        </main>

        <aside className="side">
          <Chat trip={trip} cards={cards} messages={messages} activity={activity} me={me} open={shownView === "chat"} onSent={refresh} onOpenCard={setDetail} onImport={isOrganizer ? () => setSheet("import") : undefined} />
        </aside>

        <main className="voting">
          <VoteDeck trip={trip} cards={cards} me={me} onVote={vote} onDone={() => go("ideas")} onAdd={() => go("chat")} />
        </main>

        <main className="planning">
          <PlanView trip={trip} cards={allCards} messages={messages} activity={activity} me={me} checkoutUrl={checkoutUrl} onChanged={refresh} onOpenVote={() => go("vote")} onAddIdea={() => go("chat")} />
        </main>

        {isOrganizer && (
          <main className="people">
            <PeopleView trip={trip} ideas={cards} allCards={allCards} messages={messages} activity={activity} me={me} you={data.you} onClaimed={refresh} onOpenIdea={setDetail} />
          </main>
        )}
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      {detailCard && <IdeaDetails trip={trip} card={detailCard} me={me} onVote={vote} onChanged={refresh} onClose={() => setDetail(null)} />}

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

      {askingName && (
        <WhoAreYou trip={trip} names={pickable} organizer={organizer} me={me} signIn={Boolean(trip.has_owner) && !data.you?.account}
          onPick={chooseName} onAdded={async (name) => { await refresh(); chooseName(name); }} onClose={() => setAskName(false)} />
      )}
    </div>
  );
}
