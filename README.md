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
      api/                everything the browser (or an outside agent) can call
    components/           pieces of the interface
      TripApp.js          the trip page: loads data, switches views
      ActivityCard.js     one card in the Activity Bank
      Chat.js             the group chat panel
      VoteDeck.js         swipe to vote
    lib/                  logic with no interface
      ideas.js            createCardsFromMessage: the one door every idea comes through
      llm.js              the only file that talks to Claude (Anthropic SDK)
      places.js           Google Places lookup (optional)
      links.js            reading pasted links
      db.js               every database read and write
      cards.js            small helpers for card fields
    scripts/seed.mjs      the demo trip
    supabase/migrations/  the database tables

## How an idea becomes a card

1. A message arrives from the chat panel, bulk paste, or the public API.
2. All three call `createCardsFromMessage(tripId, sender, text, imageUrl)` in `lib/ideas.js`.
3. It asks the model which places the message is about (one message can hold several).
4. If `GOOGLE_PLACES_KEY` is set, each place is checked for its real address,
   coordinates and opening hours. Otherwise the card is marked "Unverified".
5. If the model fails, one card is made from the raw text so nothing is lost.

## The public API

    POST /api/trips/:tripId/ideas
    Authorization: Bearer <INGEST_TOKEN>
    { "sender": "Maya", "text": "we have to do Shibuya Sky at sunset" }

Optional fields: `link`, `name`, `location`, `budget`. The machine-readable
description is at `/api/openapi.json`.
