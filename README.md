# PLAN-IT

**Take the trip out of the groupchat.**

PLAN-IT is a web app for the friend who always ends up organizing the group trip.
Everyone's ideas (TikToks, Instagram posts, "we HAVE to go here" messages) land in
one place as tidy cards, the group votes on them, and the app turns the winners into
a realistic day-by-day plan on a calendar and a map. The organizer has the final say.

**Try it live:** https://plan-it-mu-ten.vercel.app (press "Open the Tokyo demo trip")

A class project for Yale ENAS 3110 by The PMs.

![The plan: ideas, a live map and a calendar side by side](public/slides/plan.png)

<p>
  <img src="public/slides/phone-bank.png" alt="The Activity Bank on a phone" width="260">
  &nbsp;
  <img src="public/slides/phone-vote.png" alt="Swipe to vote on a phone" width="260">
</p>

## The problem it solves

Planning a group trip today means juggling a group chat, saved Reels, screenshots,
a shared doc, Google Maps and a calendar. Ideas get lost in the scroll, nobody knows
which places are near each other, and AI planners hand back generic, overstuffed
schedules that ignore what the group actually wants. PLAN-IT keeps the group's own
ideas, checks that each day is physically possible, and keeps one shared plan.

## How it works, in six steps

1. **Start a trip.** The organizer imports the group's WhatsApp chat (or starts an
   empty trip) and sends everyone the trip link.
2. **Collect ideas.** Every place mentioned in the chat, typed into the trip's own
   **group chat** (a place, a link or a screenshot), or sent from another tool becomes
   an **Activity Card** with a photo, address, opening hours, price and who suggested
   it. All the cards live in the **Activity Bank**. Tap any card for its details.
3. **Vote.** Each friend swipes through the cards one at a time: "Into it" or "Pass".
   A vote can be changed later from the card's details.
4. **Make the plan.** The organizer presses "Make the plan". The app ranks ideas by
   votes, groups nearby places into the same day, orders each day so every place is
   open when you arrive, and adds the travel time between stops. The stay, flights,
   custom events and reservations are fixed points: the plan is built around them.
5. **Adjust.** Tap any stop for its details card: move it, edit it, add it a second
   time, mark it as a reservation (it locks in place), or take it out. On a laptop
   stops can also be dragged; on a phone, press and hold a calendar block. Tap a
   travel chip between two stops to see where the journey starts and ends, which stop
   to get on at and where to get off, and to choose walk, transit, drive or bike.
   "Add" puts a custom event, a stay or a flight on the calendar. A flight number
   fills in both airports: they are two places on the map and one block on the calendar.
   Friends drag ideas and stops too, or press Suggest: those show as dashed blocks
   for the organizer to approve or decline.
   Everyone sees the stops they are going to. Open a stop and tap "I am not going" to
   leave it, or "Show everyone's" to see the whole plan.
6. **Share.** A read-only link shares the plan, and **Save or share** saves it as a PDF,
   records the map tour as a video, or posts a "Plan update" into the group chat.
   After the trip, everyone can answer "Enjoyed?" on each stop.

## Who can do what

Friends never need an account or a password. Whoever has the trip link can join,
and the app asks "Who are you?" once and remembers the answer in that browser.

The organizer can use the app the same way, or create an account (email and
password, or "Continue with Google" where it is set up). An account keeps every
trip they organize on one **Your trips** page, with how many friends have joined
and voted, and recognises them as the organizer on any device they sign in on.
A trip made before signing in can be added with "Save to my trips".

| | Organizer (who created the trip) | Everyone else |
|---|---|---|
| Add ideas, chat and vote | Yes | Yes |
| Correct the address of an idea | Yes | Yes |
| Say "I am going" or "I am not going" to a stop | Yes | Yes, for themselves |
| See the plan | All of it | The stops they are going to, or all of it at a tap |
| Import or update from the WhatsApp chat | Yes | No |
| Make and change the plan | Yes | No, but they can **suggest** a change, by dragging or with the Suggest button |
| Add events, stays and flights, lock reservations, pick travel modes | Yes | No |
| Approve or decline suggestions | Yes | No |
| Answer "Enjoyed?" on a stop | Yes, and sees who said what | Yes |
| Save or share the plan (PDF, video, post to the group chat) | Yes | Yes |
| See who has joined, voted, seen the plan and read the chat (People) | Yes | No |
| Invite friends, share the plan | Yes | They can view the plan |

**How the app knows the organizer.** Friends only pick a name, so a name proves
nothing. When a trip is made, the browser that made it gets a private key (a cookie
that scripts cannot read) and the server checks it before every organizer action
([`lib/organizer.js`](lib/organizer.js)). To run the trip from another device, use
**Copy my private link** on the People tab, or sign in and save the trip to an
account. A friend who is not on the list can add their own name.

## Try it yourself

- **The demo:** on the home page, press **Open the Tokyo demo trip**. You get your
  own private copy of a 5-day Tokyo trip with 4 friends and 34 ideas, so you can
  vote, make the plan and move things without affecting anyone else.
- **Test login:** friends never need an account, but an organizer can sign in to
  keep all their trips on one page. A demo organizer is set up with two trips
  (a planned Tokyo trip and a Lisbon trip that is still collecting votes):
  email `demo@example.com`, password `planit-demo`. It is a made-up account for
  trying the app; the seed script ([`scripts/seed.mjs`](scripts/seed.mjs)) creates it.
- **Import a chat:** the [`samples/`](samples/) folder has made-up WhatsApp exports
  in both the iPhone format (`.zip`) and the Android format (`.txt`). Use one with
  **Import your WhatsApp group chat** on the home page. The "a day later" file has
  four extra messages, for trying **Bring in a WhatsApp or iMessage chat** inside a trip.

## Under the hood

### From a message to a card

Every idea, wherever it comes from (the group chat inside the trip, a WhatsApp
import, or the public API), goes through one function: `createCardsFromMessage` in
[`lib/ideas.js`](lib/ideas.js).

1. If the message has links, each one is opened first and boiled down to a few
   words: a map pin, a social account, a video's caption, or any web page's title,
   headings and named places ([`lib/link-preview.js`](lib/link-preview.js)). Some
   sites turn apps away (Instagram posts, for example); then the words in the
   address are used, and if those say nothing the chat asks for the place's name.
2. **Claude** (Anthropic's models, called from [`lib/llm.js`](lib/llm.js)) picks
   out every place. Typed messages go to `claude-haiku-5-5`, which is quick.
   Screenshots, and names it was unsure of, go to `claude-sonnet-5-6`, which knows
   more places. When no place is found the chat says why and asks.
3. If a Google Places key is set, each place is looked up for its real address,
   map position and opening hours ([`lib/places.js`](lib/places.js)). Without one,
   or when its daily allowance is used up, OpenStreetMap is asked instead. The card
   gets a street address, not just a district. When none is found the chat says so
   right under the new card and asks for one; without it the idea can go on the
   calendar, but not on the map.
4. If Claude cannot be reached, the message still becomes one card named after the
   raw text, so no idea is ever lost.
5. A few seconds later the card gets a photo: Google's if a Places key is set,
   otherwise Claude picks the best of a few freely licensed photos from Wikipedia
   and Wikimedia Commons ([`lib/photos.js`](lib/photos.js)).

### From votes to a plan

The itinerary is built by plain rules in [`lib/itinerary.js`](lib/itinerary.js),
not by AI, so the same votes always give the same plan and every choice can be
explained. The settings are at the top of that file and can be tuned.

1. Reservations, custom events, stays and flights are fixed points. They stay
   exactly where the organizer put them and everything else is planned around them.
2. Rank ideas by likes. Ideas nobody liked stay in the bank.
3. Starting with the most liked, put each idea in the day whose stops are closest
   to it, while keeping the days evenly filled.
4. Order each day so every place is open when you arrive, with the least travel.
5. Food stops are meals: lunch starts between 11 and 2:30, dinner starts any time
   from 5 PM and is over by 10 PM, at most two a day. Bars start at 6 PM or later.
6. Travel time is an estimate from the distance ([`lib/travel.js`](lib/travel.js);
   no paid maps service). Short hops (under 1.2 km) are walked and longer ones go by
   transit, unless the organizer picked walk, transit, drive or bike for that leg.
   The choice is kept when the plan is remade.
   The stops and lines on a transit journey come from [Transitous](https://transitous.org),
   a free community timetable. It does not cover every city, so there is always a
   Google Maps link too.
7. A day holds at most six stops and is never more than 85% busy. An idea that
   fits nowhere stays in the bank, with the reason.
8. Each day is labelled light, balanced or packed.

These rules are for the planner, not for the organizer. A stop moved by hand goes
where it was put, and the stops in its way move later. A move is only refused for
a hard fact, with the reason shown: the place is closed then, or the stop is a
locked reservation. If something overlaps a reservation, or travel would make the
group late for it, the plan shows a clear warning.

"Remake from votes" plans the voted ideas again and asks first. The message that
follows has an Undo, which puts every stop back where it was before.

### Sharing and export

Everything is under **Save or share**. **View-only link** gives a read-only page at
`/s/<shareId>` that cannot be turned into an edit link. The rest makes a PDF (a cover with the whole trip on a map,
then each day), records the map tour as a video in the browser (MP4 where the
browser can, otherwise WebM), or posts a day-by-day "Plan update" with the share
link into the group chat. The last three are built from one summary of the plan in
[`lib/plan-summary.js`](lib/plan-summary.js). Payment is not part of the current version: the "Unlock this
trip" button is turned off in [`components/PlanView.js`](components/PlanView.js)
until the team decides on pricing.

## Run it on your computer

You need **Node 20 or newer** and **Docker** (for the local database).

```bash
npm install
supabase start                # starts a local database and creates the tables
cp .env.example .env.local    # then fill it in, see below
npm run seed                  # adds the Tokyo demo trip
npm run dev                   # open http://localhost:3000
```

`supabase status` prints the two database values `.env.local` needs.

| Setting | What it is for | Needed? |
|---|---|---|
| `SUPABASE_URL` | The database address (the API URL from `supabase status`) | Yes |
| `SUPABASE_SERVICE_KEY` | The database key (the service role key from `supabase status`) | Yes |
| `ANTHROPIC_API_KEY` | Lets Claude read messages and pick photos | No: without it, each message becomes one plain card |
| `GOOGLE_PLACES_KEY` | Real addresses, map positions, opening hours and photos | No: without it, OpenStreetMap finds the addresses and photos come from Wikipedia |
| `INGEST_TOKEN` | The password outside tools must send to the public API | Only for the API |
| `STRIPE_PAYMENT_LINK` | The checkout link behind "Unlock this trip" | No: the button is off for now |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" on the sign-in page (free to set up in Google Cloud Console) | No: without them, sign-in is by email and password |

Other commands: `npm run build` checks that the app builds, `npm run lint` checks
the code, and `npm run seed` resets the demo trips and the demo organizer account
to their starting state. After pulling new code, `supabase migration up` adds any
new tables to your local database.

## Where things are

```
app/                      pages and server routes (Next.js)
  page.js                 home page: import a chat, start a trip, or open the demo
  signin/page.js          sign in or create an account (organizers only)
  trips/page.js           "Your trips": every trip a signed-in organizer runs
  t/[tripId]/page.js      the trip page
  t/[tripId]/organizer/   opening the organizer's private link on another device
  s/[shareId]/page.js     the read-only share page
  api/                    everything the browser, or an outside tool, can call
components/               the interface
  StartTrip.js            the home page panel that starts a trip
  RecentTrips.js          "Back to": the trips opened on this device, on the home page
  ChatImport.js           reading a WhatsApp export and importing it with progress
  UpdateFromChat.js       adding only the new messages from a newer export
  TripDates.js            the From and To boxes of a new trip
  WhoAreYou.js            picking or adding your name
  OrganizerDevices.js, OrganizerLink.js  the organizer's private link
  TripApp.js              the trip page: loads the trip and switches views
  Chat.js                 the group chat: messages, idea cards, "Plan update" posts, "Seen by"
  ActivityCard.js         one card in the Activity Bank
  IdeaDetails.js          an idea's details sheet, with the votes
  VoteDeck.js             swipe to vote
  PeopleView.js           the organizer's People tab: who has joined, voted and seen what
  PlanView.js             the Plan tab: make, change, share, suggest
  StopDetails.js          a stop's details card: move, edit, duplicate, reserve, "Enjoyed?"
  LocateForm.js           putting a place on the map by its address
  EventForm.js            add or edit a custom event, a stay or a flight
  LegChip.js              the travel chip between two stops, and its menu of modes
  Journey.js              where a journey starts and ends, and which stops to use
  PlanExport.js           the Save or share menu: view-only link, PDF, video, group chat
  PlanBoard.js            ideas, map and calendar side by side
  PlanCalendar.js         the calendar, with drag to move and resize
  PlanMap.js              the live map: pins, routes, Play
  PlanIdeas.js            ideas not in the plan, ready to drag in
lib/                      logic with no interface
  ideas.js                createCardsFromMessage: the one door every idea comes through
  llm.js                  the only file that talks to Claude
  links.js, link-preview.js, safe-get.js  finding links, reading what they show, fetching safely
  organizer.js            who may change the plan: the organizer's key
  itinerary.js            builds and re-times the plan (rules, no AI)
  plan-changes.js         saves a change to the plan (move, place, remove)
  going.js                who is going to a stop, and the plan as one person sees it
  flights.js              a flight number turned into two airports (from adsbdb.com)
  suggestions.js          friends' suggested changes, in words
  travel.js               travel time estimates: walk, transit, drive, bike
  plan-summary.js         the plan as plain days and stops, for every export
  plan-pdf.js, plan-video.js  the PDF and the recorded map tour
  people.js               who has joined, voted, seen the plan and read the chat
  reminders.js            the reminders on the People tab
  auth.js, passwords.js   organizer sign-in: hashed passwords and the session cookie
  google.js               "Continue with Google" (optional)
  places.js               Google Places lookups (optional)
  photos.js, photo-pick.js  finding a photo and letting Claude choose it
  maps-link.js            the "Open in Google Maps" link on a card
  use-escape.js           the Escape key closes a sheet
  recent.js, copy.js      in the browser: the trips opened on this device, copying a link
  whatsapp.js             reading WhatsApp's export format (iPhone and Android)
  db.js                   every database read and write
scripts/seed.mjs          the Tokyo demo trip and the demo organizer account
scripts/organizer-link.mjs  makes a private organizer link for a trip whose organizer lost theirs
supabase/migrations/      the database tables, one change per file
samples/                  made-up WhatsApp exports for trying the import
DESIGN.md                 the visual rules: colors, type, spacing
```

## The database

Ten tables in Supabase (Postgres):

| Table | What it holds |
|---|---|
| `trips` | One row per trip: its dates, members, the chosen travel modes (`legs`) and suggested changes |
| `cards` | One row per idea, and per custom event, stay, flight or duplicate on the plan (`kind`, `copy_of`) |
| `votes` | Who liked or passed on which idea |
| `messages` | The group chat, including "Plan update" posts |
| `chat_imports` | Which WhatsApp messages a trip has already read |
| `stop_feedback` | Each member's "Enjoyed?" answer for a stop |
| `member_activity` | When each member joined, last looked at the plan and last read the chat |
| `accounts` | Organizer accounts (friends never need one) |
| `sessions` | Which browsers are signed in |
| `organizer_keys` | The private key of each trip's organizer |

The app only talks to the database from the server, through
[`lib/db.js`](lib/db.js), so the browser never holds a database key.

## The public API

Other tools (for example an assistant inside WhatsApp) can add ideas to a trip:

```
POST /api/trips/:tripId/ideas
Authorization: Bearer <INGEST_TOKEN>

{ "sender": "Maya", "text": "we have to do Shibuya Sky at sunset" }
```

Optional fields: `link`, `name`, `location`, `budget`. The full description is at
`/api/openapi.json`.

## Built with

[Next.js](https://nextjs.org) and React,
[Supabase](https://supabase.com) for the database,
[Claude](https://www.anthropic.com) through the Anthropic SDK,
[MapLibre](https://maplibre.org) for the map,
[FullCalendar](https://fullcalendar.io) for the calendar,
and Google Places and Wikipedia for place details and photos.
Hosted on [Vercel](https://vercel.com).
