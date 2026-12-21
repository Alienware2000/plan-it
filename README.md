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

## How it works, in five steps

1. **Start a trip.** The organizer imports the group's WhatsApp chat (or starts an
   empty trip) and sends everyone the trip link.
2. **Collect ideas.** Every place mentioned in the chat, added by hand (type a place,
   paste a link or drop a screenshot), or sent from another tool becomes an **Activity Card** with a photo, address, opening hours,
   price and who suggested it. All the cards live in the **Activity Bank**.
3. **Vote.** Each friend swipes through the cards one at a time: "Into it" or "Pass".
4. **Make the plan.** The organizer presses "Make the plan". The app ranks ideas by
   votes, groups nearby places into the same day, orders each day so every place is
   open when you arrive, and adds the travel time between stops.
5. **Adjust and share.** The organizer drags stops between days and times on the
   calendar, or onto the map to see where they fit. Friends can suggest changes,
   which the organizer approves or declines. A read-only link shares the final plan.

## Who can do what

There are no accounts or passwords. Whoever has the trip link can join, and the
app asks "Who are you?" once and remembers the answer in that browser.

| | Organizer (who created the trip) | Everyone else |
|---|---|---|
| Add ideas and vote | Yes | Yes |
| Import or update from the WhatsApp chat | Yes | No |
| Make and change the plan | Yes | No, but they can **suggest** a change |
| Approve or decline suggestions | Yes | No |
| Invite friends, share the plan | Yes | They can view the plan |

## Try it yourself

- **The demo:** on the home page, press **Open the Tokyo demo trip**. You get your
  own private copy of a 5-day Tokyo trip with 4 friends and 34 ideas, so you can
  vote, make the plan and move things without affecting anyone else.
- **Import a chat:** the [`samples/`](samples/) folder has made-up WhatsApp exports
  in both the iPhone format (`.zip`) and the Android format (`.txt`). Use one with
  **Import your WhatsApp group chat** on the home page. The "a day later" file has
  four extra messages, for trying **Update from group chat** inside a trip.

## Under the hood

### From a message to a card

Every idea, wherever it comes from (the "Add an idea by hand" panel, a WhatsApp
import, or the public API), goes through one function: `createCardsFromMessage` in
[`lib/ideas.js`](lib/ideas.js).

1. **Claude** (Anthropic's `claude-haiku-5-5` model, called from
   [`lib/llm.js`](lib/llm.js)) reads the message and picks out every place it
   mentions. One message can hold several places.
2. If a Google Places key is set, each place is looked up for its real address,
   map position and opening hours ([`lib/places.js`](lib/places.js)). Without one,
   the card says "not checked yet".
3. If Claude cannot be reached, the message still becomes one card named after the
   raw text, so no idea is ever lost.
4. A few seconds later the card gets a photo: Google's if a Places key is set,
   otherwise Claude picks the best of a few freely licensed photos from Wikipedia
   and Wikimedia Commons ([`lib/photos.js`](lib/photos.js)).

### From votes to a plan

The itinerary is built by plain rules in [`lib/itinerary.js`](lib/itinerary.js),
not by AI, so the same votes always give the same plan and every choice can be
explained. The settings are at the top of that file and can be tuned.

1. Rank ideas by likes. Ideas nobody liked stay in the bank.
2. Starting with the most liked, put each idea in the day whose stops are closest
   to it, while keeping the days evenly filled.
3. Order each day so every place is open when you arrive, with the least travel.
4. Food stops are meals: lunch starts between 11:30 and 2, dinner between 6 and 9,
   at most two a day. Bars start at 6 PM or later.
5. Travel time comes from distance: short hops (under 1.2 km) are walked, longer
   ones are taken by train or taxi.
6. A day holds at most six stops and is never more than 85% busy. An idea that
   fits nowhere stays in the bank, with the reason.
7. Each day is labelled light, balanced or packed.

When the organizer moves a stop, both days are re-timed with the same rules. A
move that cannot work, such as a place that is closed that day, is refused with
the reason. A stop dragged to a specific time keeps that time.

### Sharing

**Copy share link** gives a read-only page at `/s/<shareId>`. It cannot be turned
into an edit link. Payment is not part of the current version: the "Unlock this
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
| `GOOGLE_PLACES_KEY` | Real addresses, map positions, opening hours and photos | No: without it, cards say "not checked yet" and photos come from Wikipedia |
| `INGEST_TOKEN` | The password outside tools must send to the public API | Only for the API |
| `STRIPE_PAYMENT_LINK` | The checkout link behind "Unlock this trip" | No: the button is off for now |

Other commands: `npm run build` checks that the app builds, `npm run lint` checks
the code, and `npm run seed` resets the demo trip to its starting state.

## Where things are

```
app/                      pages and server routes (Next.js)
  page.js                 home page: import a chat, start a trip, or open the demo
  t/[tripId]/page.js      the trip page
  s/[shareId]/page.js     the read-only share page
  api/                    everything the browser, or an outside tool, can call
components/               the interface
  StartTrip.js            the home page panel that starts a trip
  ChatImport.js           reading a WhatsApp export and importing it with progress
  UpdateFromChat.js       adding only the new messages from a newer export
  TripApp.js              the trip page: loads the trip and switches views
  Chat.js                 the "Add an idea by hand" panel
  ActivityCard.js         one card in the Activity Bank
  VoteDeck.js             swipe to vote
  PlanView.js             the Plan tab: make, share, suggest
  PlanBoard.js            ideas, map and calendar side by side
  PlanCalendar.js         the calendar, with drag to move and resize
  PlanMap.js              the live map: pins, routes, Play
  PlanIdeas.js            ideas not in the plan, ready to drag in
lib/                      logic with no interface
  ideas.js                createCardsFromMessage: the one door every idea comes through
  llm.js                  the only file that talks to Claude
  itinerary.js            builds and re-times the plan (rules, no AI)
  places.js               Google Places lookups (optional)
  photos.js, photo-pick.js  finding a photo and letting Claude choose it
  whatsapp.js             reading WhatsApp's export format (iPhone and Android)
  db.js                   every database read and write
scripts/seed.mjs          the Tokyo demo trip
supabase/migrations/      the database tables, one change per file
samples/                  made-up WhatsApp exports for trying the import
DESIGN.md                 the visual rules: colors, type, spacing
```

## The database

Five tables in Supabase (Postgres): `trips`, `cards` (one per idea), `votes`,
`messages` (the group chat) and `chat_imports` (which WhatsApp messages a trip has
already read). The app only talks to the database from the server, through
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
