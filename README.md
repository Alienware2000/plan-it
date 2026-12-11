# Plan-It

A web app for the friend who organizes a group trip. Friends send ideas, each
idea becomes an Activity Card, the group votes, and the app drafts a
day-by-day itinerary. Class project for Yale ENAS 3110 (The PMs).

## Run it on your computer

You need Node 20 or newer and Docker (for the local database).

    npm install
    supabase start          # starts a local database and creates the tables
    cp .env.example .env.local   # then fill it in (see below)
    npm run seed            # adds the demo trip: Tokyo, 5 days, 4 friends
    npm run dev             # open http://localhost:3000

For the local database, `supabase status` prints the two values `.env.local`
needs: the API URL goes in `SUPABASE_URL`, the service role key in
`SUPABASE_SERVICE_KEY`.

Without `ANTHROPIC_API_KEY` the app still works: a message becomes one card named
after the raw text. With it, the model reads the message and fills the card in.

## Where things are

    app/                  pages and API routes
      page.js             home page: start a trip
      t/[tripId]/page.js  the trip page
      s/[shareId]/page.js the read-only share page
      api/                everything the browser (or an outside agent) can call
    components/           pieces of the interface
      TripApp.js          the trip page: loads data, switches views
      ActivityCard.js     one card in the Activity Bank
      Chat.js             the group chat panel
      VoteDeck.js         swipe to vote
      PlanView.js         the Plan tab: generate, share, unlock
      PlanBoard.js        timeline and map side by side; owns what they share (day in focus, selected stop)
      PlanDays.js         the timeline, with stops you can move
      PlanMap.js          the live map: pins, routes, camera
      Photo.js            a card's photo
    lib/                  logic with no interface
      ideas.js            createCardsFromMessage: the one door every idea comes through
      llm.js              the only file that talks to Claude (Anthropic SDK)
      places.js           Google Places lookup (optional)
      itinerary.js        builds and re-times the itinerary (plain rules, no AI)
      photos.js           finds candidate photos of a place
      photo-pick.js       asks Claude to choose the best candidate
      mapstyle.js         map colours and English labels
      links.js            reading pasted links
      db.js               every database read and write
      cards.js            small helpers for card fields
    scripts/seed.mjs      the demo trip (its photos are remembered in seed-photos.json)
    supabase/migrations/  the database tables

## How an idea becomes a card

1. A message arrives from the chat panel, bulk paste, or the public API.
2. All three call `createCardsFromMessage(tripId, sender, text, imageUrl)` in `lib/ideas.js`.
3. It asks the model which places the message is about (one message can hold several).
4. If `GOOGLE_PLACES_KEY` is set, each place is checked for its real address,
   coordinates and opening hours. Otherwise the card is marked "Unverified".
5. If the model fails, one card is made from the raw text so nothing is lost.
6. A few seconds after the card appears it gets a photo: Google's when a
   Places key is set, otherwise the best of a few from Wikipedia, chosen by Claude.

## How the itinerary is made

`lib/itinerary.js` does this with plain rules, so the same votes always give
the same plan. The settings are at the top of that file.

1. Rank ideas by likes. Ideas nobody liked stay in the bank.
2. Starting from the most liked, each idea joins the day whose other stops are closest.
3. Within a day, stops go in the order with the least travel where every place is open on arrival.
4. Travel time is estimated from distance (walk short hops, ride longer ones).
5. A day runs 9:00 to 21:00 and holds at most six stops and two meals.
6. Each day is scored light, balanced or packed.

Moving a stop to another day re-times both days with the same rules. A move
that cannot work (the place is closed that day) is refused with the reason.

## Sharing and checkout

- "Share plan" copies a read-only link, `/s/<shareId>`. It cannot be turned into an edit link.
- "Unlock this trip, $12" opens the Stripe Payment Link in `STRIPE_PAYMENT_LINK`.
  There is no payment code in this app. Without the setting the button is hidden.

## The public API

    POST /api/trips/:tripId/ideas
    Authorization: Bearer <INGEST_TOKEN>
    { "sender": "Maya", "text": "we have to do Shibuya Sky at sunset" }

Optional fields: `link`, `name`, `location`, `budget`. The machine-readable
description is at `/api/openapi.json`.
