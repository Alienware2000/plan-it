// Fills the database with the demo data.
// Run it with:  npm run seed
// Running it again wipes the demo trips and starts them fresh.
//
// What it makes:
//   tokyo, tokyo-template   the Tokyo demo: 5 days, 4 friends, 34 ideas, with
//                           the flight home, the Airbnb and one reservation
//                           already in place. Not planned yet, so a visitor
//                           gets to press "Make the plan".
//   a demo organizer account (see DEMO_ACCOUNT below) that owns two trips:
//   demo-tokyo              the same Tokyo trip, already planned, with a
//                           chosen travel mode, "Enjoyed?" answers, a
//                           suggestion waiting and a friend who has not joined
//   demo-lisbon             a second trip that is still collecting votes

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { generateItinerary, moveCard } from "../lib/itinerary.js";
import { hashPassword } from "../lib/passwords.js";
import { findPhoto } from "../lib/photos.js";
import { distanceKm, estimateMinutes } from "../lib/travel.js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

const MEMBERS = ["Alex", "Maya", "Jordan", "Sarah"];

// The demo organizer account, for graders and for testing sign-in.
// This is a made-up login on a domain reserved for examples. It is written
// down here and in the README ("Test login"), and nowhere else.
const DEMO_ACCOUNT = { email: "demo@example.com", name: "Alex", password: "planit-demo" };

// Opening hours helpers. Times are minutes after midnight; Sunday is day 0.
const t = (hour, minute = 0) => hour * 60 + minute;
const everyDay = (open, close) => Array(7).fill([open, close]);
const closedOn = (weekday, open, close) => everyDay(open, close).map((day, i) => (i === weekday ? null : day));

// name, note, area, address, lat, lng, category, budget, minutes, hours, suggested by, link, likes
const CARDS = [
  ["Senso-ji", "Tokyo's oldest temple, with the Nakamise snack street", "Asakusa", "2 Chome-3-1 Asakusa, Taito City, Tokyo", 35.7148, 139.7967, "sight", "free", 75, everyDay(t(6), t(17)), "Sarah", null, ["Alex", "Maya", "Jordan", "Sarah"]],
  ["teamLab Planets", "Walk barefoot through rooms of light and water", "Toyosu", "6 Chome-1-16 Toyosu, Koto City, Tokyo", 35.6491, 139.7898, "activity", "$$", 120, everyDay(t(9), t(22)), "Jordan", "https://www.instagram.com/reel/C8teamlabplanets/", ["Alex", "Maya", "Jordan", "Sarah"]],
  ["Tsukiji Outer Market", "Morning stalls for tamago, tuna and fresh uni", "Tsukiji", "4 Chome-16-2 Tsukiji, Chuo City, Tokyo", 35.6654, 139.7707, "food", "$", 90, closedOn(0, t(8), t(14)), "Maya", "https://www.tiktok.com/@tokyoeats/video/7301122334455667788", ["Alex", "Maya", "Sarah"]],
  ["Meiji Shrine", "A quiet forest shrine next to Harajuku", "Harajuku", "1-1 Yoyogikamizonocho, Shibuya City, Tokyo", 35.6764, 139.6993, "sight", "free", 60, everyDay(t(6), t(17)), "Sarah", null, ["Alex", "Sarah", "Jordan"]],
  ["Omoide Yokocho", "Tiny yakitori alley by Shinjuku Station", "Shinjuku", "1 Chome-2 Nishishinjuku, Shinjuku City, Tokyo", 35.6929, 139.6996, "food", "$", 90, everyDay(t(17), t(24)), "Jordan", "https://www.instagram.com/reel/C7yakitorialley/", ["Jordan", "Maya", "Alex"]],
  ["Golden Gai", "Six alleys of bars that seat about eight people each", "Shinjuku", "1 Chome-1-6 Kabukicho, Shinjuku City, Tokyo", 35.694, 139.7047, "nightlife", "$$", 90, everyDay(t(19), t(26)), "Jordan", null, ["Jordan", "Maya"]],
  ["Ghibli Museum", "Miyazaki's museum; tickets sell out a month ahead", "Mitaka", "1 Chome-1-83 Shimorenjaku, Mitaka, Tokyo", 35.6962, 139.5704, "activity", "$", 120, closedOn(2, t(10), t(17)), "Maya", null, ["Maya", "Sarah"]],
  ["Shimokitazawa thrifting", "Vintage shops packed into a few walkable blocks", "Shimokitazawa", "2 Chome Kitazawa, Setagaya City, Tokyo", 35.6617, 139.668, "shopping", "$$", 120, everyDay(t(12), t(20)), "Maya", "https://www.tiktok.com/@thriftjapan/video/7299887766554433221", ["Maya", "Sarah", "Jordan"]],
  ["Ichiran Shibuya", "Solo-booth tonkotsu ramen, open all night", "Shibuya", "1 Chome-22-7 Jinnan, Shibuya City, Tokyo", 35.661, 139.701, "food", "$", 45, everyDay(0, 1440), "Alex", null, ["Alex", "Jordan"]],
  ["Tokyo Skytree", "The city from 450 metres up", "Sumida", "1 Chome-1-2 Oshiage, Sumida City, Tokyo", 35.7101, 139.8107, "sight", "$$", 90, everyDay(t(10), t(21)), "Alex", null, ["Alex"]],
  ["Akihabara Electric Town", "Arcades, retro games and anime shops", "Akihabara", "1 Chome Sotokanda, Chiyoda City, Tokyo", 35.7023, 139.7745, "shopping", "$$", 120, everyDay(t(10), t(20)), "Jordan", null, ["Jordan", "Alex"]],
  ["Shinjuku Gyoen", "Big calm garden, good for a slow morning", "Shinjuku", "11 Naitomachi, Shinjuku City, Tokyo", 35.6852, 139.7101, "nature", "$", 90, closedOn(1, t(9), t(16, 30)), "Sarah", null, ["Sarah", "Maya", "Alex"]],
  ["Nakameguro canal walk", "Cafes and small shops along the Meguro River", "Nakameguro", "1 Chome Kamimeguro, Meguro City, Tokyo", 35.6443, 139.699, "nature", "free", 60, null, "Sarah", "https://www.instagram.com/p/C6nakameguro/", ["Sarah"]],
  ["Uobei Shibuya", "Conveyor-belt sushi delivered by a tiny bullet train", "Shibuya", "2 Chome-29-11 Dogenzaka, Shibuya City, Tokyo", 35.6592, 139.6986, "food", "$", 60, everyDay(t(11), t(23)), "Alex", "https://www.tiktok.com/@sushitrain/video/7288112233445566778", ["Alex", "Maya", "Jordan", "Sarah"]],
  ["Shibuya Sky", "Open-air rooftop over the Shibuya crossing, best at sunset", "Shibuya", "2 Chome-24-12 Shibuya, Shibuya City, Tokyo", 35.6585, 139.7021, "sight", "$$", 75, everyDay(t(10), t(22, 30)), "Maya", "https://www.tiktok.com/@tokyoviews/video/7311223344556677889", ["Maya", "Alex", "Sarah"]],
  ["Afuri Harajuku", "Light yuzu ramen, a short walk from Takeshita Street", "Harajuku", "3 Chome-63-1 Sendagaya, Shibuya City, Tokyo", 35.6723, 139.7046, "food", "$", 45, everyDay(t(10), t(23)), "Alex", null, ["Alex", "Jordan", "Maya"]],
  ["Takeshita Street", "Crepes, sticker booths and loud Harajuku fashion", "Harajuku", "1 Chome Jingumae, Shibuya City, Tokyo", 35.6716, 139.7031, "shopping", "$", 60, everyDay(t(10), t(20)), "Maya", "https://www.instagram.com/reel/C9takeshita/", ["Maya", "Jordan", "Sarah"]],
  ["Tokyo National Museum", "Samurai armour, kimono and woodblock prints", "Ueno", "13-9 Uenokoen, Taito City, Tokyo", 35.7188, 139.7765, "sight", "$", 120, closedOn(1, t(9, 30), t(17)), "Sarah", null, ["Sarah", "Alex"]],
  ["Ueno Park", "Ponds, street performers and a walk between museums", "Ueno", "Uenokoen, Taito City, Tokyo", 35.7148, 139.7741, "nature", "free", 60, null, "Sarah", null, ["Sarah", "Maya"]],
  ["Imperial Palace East Gardens", "Moats, old castle walls and clipped pines", "Marunouchi", "1-1 Chiyoda, Chiyoda City, Tokyo", 35.6852, 139.7528, "nature", "free", 75, closedOn(1, t(9), t(16)), "Sarah", null, ["Sarah", "Alex"]],
  ["Gonpachi Nishi-Azabu", "The big wooden izakaya with skewers and soba", "Roppongi", "1 Chome-13-11 Nishiazabu, Minato City, Tokyo", 35.6598, 139.7227, "food", "$$$", 90, everyDay(t(11, 30), t(27)), "Jordan", "https://www.instagram.com/reel/C9gonpachi/", ["Jordan", "Alex", "Maya"]],
  ["Karaoke Kan Shibuya", "Private karaoke rooms, late into the night", "Shibuya", "30-8 Udagawacho, Shibuya City, Tokyo", 35.6605, 139.6985, "nightlife", "$$", 120, everyDay(t(11), t(29)), "Jordan", null, ["Alex", "Maya", "Jordan", "Sarah"]],
  ["Odaiba waterfront", "Bay views, the Rainbow Bridge and a giant robot statue", "Odaiba", "1 Chome-4 Daiba, Minato City, Tokyo", 35.6298, 139.7753, "nature", "free", 90, null, "Jordan", null, ["Jordan"]],
  ["Mori Art Museum", "Contemporary art on the 53rd floor in Roppongi", "Roppongi", "6 Chome-10-1 Roppongi, Minato City, Tokyo", 35.6604, 139.7292, "activity", "$$", 90, everyDay(t(10), t(22)), "Sarah", null, ["Sarah"]],
  ["Tokyo DisneySea", "A full day of rides and harbour shows", "Urayasu", "1-13 Maihama, Urayasu, Chiba", 35.6267, 139.8851, "activity", "$$$", 360, everyDay(t(9), t(21)), "Maya", "https://www.tiktok.com/@parksjapan/video/7322334455667788990", ["Maya"]],
  ["Mount Takao hike", "An easy trail an hour west, with city views from the top", "Hachioji", "Takaomachi, Hachioji, Tokyo", 35.6251, 139.2437, "nature", "free", 300, null, "Sarah", null, ["Sarah"]],
  ["Tokyo Tower", "The orange tower, lit up after dark", "Shiba", "4 Chome-2-8 Shibakoen, Minato City, Tokyo", 35.6586, 139.7454, "sight", "$$", 60, everyDay(t(9), t(23)), "Alex", null, ["Alex", "Jordan"]],
  ["Ryogoku sumo morning practice", "Watch wrestlers train at a stable, then eat chanko stew", "Ryogoku", "1 Chome-3-28 Yokoami, Sumida City, Tokyo", 35.6969, 139.7933, "activity", "$$", 120, everyDay(t(8), t(11)), "Jordan", null, ["Jordan"]],
  ["Kappabashi Kitchen Street", "Knives, ceramics and plastic display food", "Asakusa", "3 Chome-18-2 Matsugaya, Taito City, Tokyo", 35.7143, 139.7886, "shopping", "$", 75, closedOn(0, t(10), t(17)), "Maya", null, ["Maya"]],
  ["Daikanyama T-Site", "A bookshop you can lose an afternoon in", "Daikanyama", "17-5 Sarugakucho, Shibuya City, Tokyo", 35.6491, 139.6998, "shopping", "$$", 75, everyDay(t(9), t(22)), "Sarah", "https://www.instagram.com/p/C9daikanyama/", ["Sarah"]],
  ["Hie Shrine", "A tunnel of red torii gates in the middle of the city", "Akasaka", "2 Chome-10-5 Nagatacho, Chiyoda City, Tokyo", 35.6747, 139.7396, "sight", "free", 45, everyDay(t(6), t(17)), "Sarah", null, ["Sarah"]],
  ["Tsukishima Monja Street", "Grill your own monjayaki at the table", "Tsukishima", "1 Chome-3 Tsukishima, Chuo City, Tokyo", 35.6636, 139.7818, "food", "$$", 75, everyDay(t(11), t(22)), "Alex", null, ["Alex", "Maya"]],
  ["Kamakura day trip", "The Great Buddha and the bamboo temple, an hour south", "Kamakura", "4 Chome-2-28 Hase, Kamakura, Kanagawa", 35.3167, 139.5357, "sight", "$", 330, everyDay(t(8), t(17)), "Jordan", null, ["Jordan"]],
  ["Yanaka Ginza", "Old-Tokyo shopping street with croquettes and cats", "Yanaka", "3 Chome-13-1 Yanaka, Taito City, Tokyo", 35.7276, 139.765, "shopping", "$", 75, everyDay(t(10), t(18)), "Sarah", null, ["Sarah"]],
];

// The second trip of the demo organizer: Lisbon, still collecting votes.
// Same columns as CARDS above.
const LISBON_MEMBERS = ["Alex", "Maya", "Tiago", "Ines"];
const LISBON_CARDS = [
  ["Pastéis de Belém", "The original custard tarts, still warm from the oven", "Belem", "R. de Belem 84-92, Lisbon", 38.6975, -9.2032, "food", "$", 45, everyDay(t(8), t(21)), "Maya", "https://www.tiktok.com/@lisboneats/video/7301000000000000001", ["Alex", "Maya"]],
  ["Jerónimos Monastery", "Carved stone cloisters from the age of the explorers", "Belem", "Praca do Imperio, Lisbon", 38.6979, -9.2068, "sight", "$$", 90, closedOn(1, t(9, 30), t(18)), "Alex", null, ["Alex"]],
  ["Tram 28", "The yellow tram that rattles up through Alfama", "Alfama", "Praca Martim Moniz, Lisbon", 38.7169, -9.1365, "activity", "$", 60, null, "Tiago", null, ["Alex", "Maya"]],
  ["Miradouro da Senhora do Monte", "The highest viewpoint in town, best at sunset", "Graca", "Largo Monte, Lisbon", 38.7191, -9.1327, "sight", "free", 45, null, "Maya", "https://www.instagram.com/reel/C9lisbonview/", ["Maya"]],
  ["Time Out Market Lisboa", "A food hall with a stall from every famous kitchen in town", "Cais do Sodre", "Av. 24 de Julho 49, Lisbon", 38.707, -9.1459, "food", "$$", 75, everyDay(t(10), t(24)), "Alex", null, ["Alex", "Maya"]],
  ["LX Factory", "An old factory turned into shops, a bookshop and bars", "Alcantara", "R. Rodrigues de Faria 103, Lisbon", 38.7035, -9.1789, "shopping", "$$", 120, everyDay(t(10), t(22)), "Ines", null, ["Alex"]],
  ["Castelo de Sao Jorge", "Castle walls and peacocks above the old town", "Alfama", "R. de Santa Cruz do Castelo, Lisbon", 38.7139, -9.1335, "sight", "$$", 90, everyDay(t(9), t(19)), "Tiago", null, ["Maya"]],
  ["Pink Street", "Bars along the street that is painted pink", "Cais do Sodre", "R. Nova do Carvalho, Lisbon", 38.7069, -9.1437, "nightlife", "$$", 120, everyDay(t(18), t(27)), "Maya", null, ["Alex"]],
  ["Sintra day trip", "Pena Palace and the misty hills, 40 minutes away by train", "Sintra", "Estrada da Pena, Sintra", 38.7876, -9.3906, "sight", "$$", 360, everyDay(t(9, 30), t(18)), "Alex", null, []],
];
const LISBON_CHAT = [
  ["Maya", "pasteis de belem the second we land https://www.tiktok.com/@lisboneats/video/7301000000000000001", "Pastéis de Belém"],
  ["Tiago", "you have to ride tram 28 at least once", "Tram 28"],
  ["Alex", "sintra for a day? it is only 40 min by train", "Sintra day trip"],
];

// Chat lines, each tied to the card it produced.
const CHAT = [
  ["Jordan", "ok this place is unreal https://www.instagram.com/reel/C8teamlabplanets/", "teamLab Planets"],
  ["Maya", "tsukiji for breakfast one morning?? https://www.tiktok.com/@tokyoeats/video/7301122334455667788", "Tsukiji Outer Market"],
  ["Sarah", "can we do senso-ji early before it gets packed", "Senso-ji"],
  ["Alex", "conveyor belt sushi with the little train, non negotiable https://www.tiktok.com/@sushitrain/video/7288112233445566778", "Uobei Shibuya"],
  ["Jordan", "golden gai one night, then yakitori alley", "Golden Gai"],
];

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// Photos for the demo cards. They are looked up once and remembered in
// seed-photos.json, so seeding again is instant and does not depend on
// the photo site being reachable (useful right before a demo).
const PHOTO_FILE = new URL("./seed-photos.json", import.meta.url);

async function loadPhotos(rows = CARDS, destination = "Tokyo, Japan") {
  const photos = existsSync(PHOTO_FILE) ? JSON.parse(readFileSync(PHOTO_FILE, "utf8")) : {};
  const missing = rows.filter((row) => !photos[row[0]]);
  for (const [name, note, , , , , category] of missing) {
    const photo = await findPhoto({ name, note, category }, destination).catch(() => null);
    if (photo) photos[name] = photo;
    console.log(photo ? `Found a photo for ${name}` : `No photo for ${name}`);
    await new Promise((done) => setTimeout(done, 9000)); // the photo site allows only a few lookups a minute
  }
  if (missing.length > 0) writeFileSync(PHOTO_FILE, JSON.stringify(photos, null, 2) + "\n");
  return photos;
}

// Writes one trip with its ideas, votes and chat, and returns
// { trip, cards }: the saved trip row, and its cards each with `likes`.
//   details  { name, destination, startDate, endDate, members, owner }
//   rows     the ideas, in the column order of CARDS
//   chat     chat lines, in the shape of CHAT
async function seedTrip(tripId, shareId, details, rows, chat) {
  const photos = await loadPhotos(rows, details.destination);
  check(await db.from("trips").delete().eq("id", tripId));
  const trip = check(
    await db.from("trips").insert({
      id: tripId,
      name: details.name,
      destination: details.destination,
      start_date: details.startDate,
      end_date: details.endDate,
      members: details.members,
      organizer: details.members[0],
      share_id: shareId,
      owner_account: details.owner || null,
    }).select().single()
  );

  const now = Date.now();
  const cards = check(
    await db
      .from("cards")
      .insert(
        rows.map(([name, note, area, address, lat, lng, category, budget, duration_min, hours, suggested_by, source_link], i) => ({
          trip_id: tripId,
          name, note, area, address, lat, lng, category, budget, duration_min, hours, suggested_by, source_link,
          source_kind: "seed",
          image_url: photos[name]?.url || null,
          image_page: photos[name]?.page || null,
          verified: true,
          created_at: new Date(now - (rows.length - i) * 3600_000).toISOString(),
        }))
      )
      .select()
  );
  const idOf = Object.fromEntries(cards.map((card) => [card.name, card.id]));

  const votes = rows.flatMap((row) => row[12].map((member) => ({ card_id: idOf[row[0]], member, liked: true })));
  // A few passes too, so the numbers on "Your trips" are not all likes.
  for (const pass of details.passes || []) votes.push({ card_id: idOf[pass[1]], member: pass[0], liked: false });
  if (votes.length > 0) check(await db.from("votes").insert(votes));

  check(
    await db.from("messages").insert(
      chat.map(([sender, text, cardName], i) => ({
        trip_id: tripId,
        sender,
        text,
        status: "done",
        card_ids: [idOf[cardName]],
        created_at: new Date(now - (chat.length - i) * 1800_000).toISOString(),
      }))
    )
  );

  console.log(`Seeded "${tripId}": ${cards.length} ideas, ${votes.length} votes, ${chat.length} chat messages.`);
  const likesOf = Object.fromEntries(rows.map((row) => [row[0], row[12]]));
  return { trip, cards: cards.map((card) => ({ ...card, likes: likesOf[card.name] || [], skips: [] })) };
}

// ---------- the things that are fixed before any planning ----------

// The Tokyo trip already has three things nobody votes on: where the group
// sleeps, the flight home, and museum tickets that are already booked.
// They sit on the plan from the start, and the planner works around them.
async function addFixedThings(trip, cards) {
  const base = { trip_id: trip.id, status: "scheduled", category: "other", source_kind: "plan", suggested_by: trip.organizer, verified: true, travel_min: 0, reserved: false, attachment_link: null };
  const added = check(
    await db.from("cards").insert([
      {
        ...base,
        kind: "stay",
        name: "Airbnb in Shinjuku",
        address: "2 Chome Kabukicho, Shinjuku City, Tokyo", area: "Shinjuku", lat: 35.6961, lng: 139.7062,
        // Check in at 3 PM on the first day, check out at 11 AM on the last: four nights.
        day_index: 0, start_min: t(15), pinned_min: t(15), duration_min: 4 * 1440 - 4 * 60,
        notes: "Check in from 3 PM. The door code is in the group chat.",
        attachment_link: "https://www.airbnb.com/trips",
      },
      {
        ...base,
        kind: "flight",
        name: "Flight home from Haneda",
        address: "Haneda Airport Terminal 3, Ota City, Tokyo", area: "Haneda", lat: 35.5494, lng: 139.7798,
        day_index: 4, start_min: t(19, 10), pinned_min: t(19, 10), duration_min: 120,
        reserved: true, // a flight does not move
        notes: "Departs 7:10 PM. Be at the airport by 5.",
      },
    ]).select()
  );

  // The Ghibli Museum sells timed tickets, and the group has theirs: Sunday at 10.
  const ghibli = cards.find((card) => card.name === "Ghibli Museum");
  check(
    await db.from("cards").update({
      status: "scheduled", day_index: 2, start_min: t(10), pinned_min: t(10), travel_min: 0,
      reserved: true,
      notes: "Tickets are booked for the 10 AM entry. Bring the confirmation email.",
      attachment_link: "https://www.ghibli-museum.jp/en/tickets/",
    }).eq("id", ghibli.id)
  );
  Object.assign(ghibli, { reserved: true, status: "scheduled", day_index: 2, start_min: t(10), pinned_min: t(10) });
  // The fixed points, for the planner to work around (see generateItinerary's `fixed`).
  return [...added, ghibli];
}

// The ideas the planner is free to place: not the ones already fixed above.
// (The same rule as app/api/trips/[tripId]/itinerary/route.js.)
const freeToPlan = (cards) => cards.filter((card) => !(card.reserved && card.status === "scheduled"));

// Picks one leg of a plan and says the group takes a taxi there: the longest
// hop of the trip, where a car is at least as quick as the train.
// Returns { key, minutes, cardId } or null when no hop qualifies.
function taxiLeg(plan, cards) {
  const byId = Object.fromEntries(cards.map((card) => [card.id, card]));
  let best = null;
  for (const day of plan.days) {
    for (let i = 1; i < day.stops.length; i++) {
      const from = byId[day.stops[i - 1].cardId];
      const to = byId[day.stops[i].cardId];
      const km = distanceKm(from, to);
      const minutes = estimateMinutes(km, "drive");
      if (minutes > day.stops[i].travel) continue; // it must fit the gap that is already there
      if (!best || km > best.km) best = { key: `${from.id}>${to.id}`, minutes, cardId: to.id, km };
    }
  }
  return best;
}

// The Tokyo demo as a visitor first sees it: ideas and votes, the fixed
// things in place, and no plan yet.
async function seedTokyo(tripId, shareId, details = {}) {
  const { trip, cards } = await seedTrip(tripId, shareId, {
    name: "Tokyo with the group", destination: "Tokyo, Japan", startDate: "2027-05-14", endDate: "2027-05-18", members: MEMBERS, ...details,
  }, CARDS, CHAT);
  const fixed = await addFixedThings(trip, cards);

  // One travel choice is made ahead of time, so the plan shows a chosen mode
  // once it is built: for the longest hop the planner would make, a taxi.
  const leg = taxiLeg(generateItinerary(trip, freeToPlan(cards), { fixed }), [...cards, ...fixed]);
  if (leg) check(await db.from("trips").update({ legs: { [leg.key]: "drive" } }).eq("id", tripId));
  return { trip, cards, leg, fixed };
}

// ---------- the demo organizer and their two trips ----------

async function seedOrganizer() {
  // Start the account fresh. Its old sessions go with it.
  check(await db.from("accounts").delete().eq("email", DEMO_ACCOUNT.email));
  const account = check(
    await db.from("accounts")
      .insert({ email: DEMO_ACCOUNT.email, name: DEMO_ACCOUNT.name, password_hash: hashPassword(DEMO_ACCOUNT.password) })
      .select().single()
  );

  // Trip one: Tokyo, already planned. Priya was invited and has not joined.
  const members = [...MEMBERS, "Priya"];
  const { trip, cards, leg, fixed } = await seedTokyo("demo-tokyo", "demo-tokyo-plan", {
    members, owner: account.id, passes: [["Maya", "Mount Takao hike"], ["Jordan", "Tokyo DisneySea"], ["Alex", "Kamakura day trip"]],
  });

  // Build the plan the way "Make the plan" does, and save it.
  const plan = generateItinerary(trip, freeToPlan(cards), { fixed, legs: leg ? { [leg.key]: "drive" } : null });
  const saves = [];
  for (const day of plan.days) {
    for (const stop of day.stops) {
      const travel = leg && stop.cardId === leg.cardId ? leg.minutes : stop.travel;
      // A fixed point (the flight, the booked museum) stays as it is; only the travel to it is saved.
      const changes = stop.fixed ? { travel_min: travel } : { status: "scheduled", day_index: day.index, start_min: stop.start, travel_min: travel, plan_note: null };
      saves.push(db.from("cards").update(changes).eq("id", stop.cardId));
    }
  }
  for (const left of plan.leftover) saves.push(db.from("cards").update({ plan_note: left.reason }).eq("id", left.cardId));
  (await Promise.all(saves)).forEach(check);

  const now = Date.now();
  const ago = (minutes) => new Date(now - minutes * 60_000).toISOString();
  const placed = Object.fromEntries(plan.days.flatMap((day) => day.stops.filter((stop) => !stop.fixed).map((stop) => [stop.cardId, day.index])));
  const live = cards.map((card) => (placed[card.id] === undefined ? card : { ...card, status: "scheduled", day_index: placed[card.id] }));

  // Maya has suggested a change the organizer has not answered yet: a stop
  // from the second day moved to another day (the first such move that can work).
  let suggestions = [];
  const weekdayOf = (dayIndex) => new Date(Date.parse(`${trip.start_date}T12:00:00Z`) + dayIndex * 86400000).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  for (const stop of (plan.days[1]?.stops || []).filter((s) => !s.fixed)) {
    const toDay = [3, 2, 0, 4].find((dayIndex) => moveCard(trip, live, stop.cardId, dayIndex).ok);
    if (toDay === undefined) continue;
    const moved = live.find((card) => card.id === stop.cardId);
    suggestions = [{ id: "seedmaya", member: "Maya", cardId: moved.id, dayIndex: toDay, text: `move ${moved.name} to ${weekdayOf(toDay)}`, at: ago(12) }];
    break;
  }

  check(await db.from("trips").update({
    planned_at: ago(45),
    last_change: { id: "seedplan", member: "Alex", text: "made the plan", at: ago(45) },
    suggestions,
  }).eq("id", trip.id));

  // Who has done what. Priya has no row: she has not opened the link.
  check(await db.from("member_activity").insert([
    { trip_id: trip.id, member: "Alex", joined_at: ago(3000), last_seen_at: ago(1), plan_seen_at: ago(1), chat_read_at: ago(1) },
    { trip_id: trip.id, member: "Maya", joined_at: ago(2900), last_seen_at: ago(12), plan_seen_at: ago(12), chat_read_at: ago(12) },
    { trip_id: trip.id, member: "Jordan", joined_at: ago(2800), last_seen_at: ago(30), plan_seen_at: ago(30), chat_read_at: ago(600) },
    { trip_id: trip.id, member: "Sarah", joined_at: ago(2700), last_seen_at: ago(900), plan_seen_at: null, chat_read_at: ago(900) },
  ]));

  // A few "Enjoyed?" answers on the first day's stops, so the tallies show.
  const answers = [["Maya", "again"], ["Jordan", "yes"], ["Sarah", "yes"], ["Alex", "again"], ["Maya", "mid"], ["Jordan", "yes"]];
  const firstDay = plan.days[0].stops.slice(0, 2);
  const feedback = firstDay.flatMap((first, i) => answers.slice(i * 3, i * 3 + 3).map(([member, answer]) => ({ card_id: first.cardId, member, answer })));
  if (feedback.length > 0) check(await db.from("stop_feedback").insert(feedback));

  // Trip two: Lisbon, where only two of four have joined and voted so far.
  const lisbon = await seedTrip("demo-lisbon", "demo-lisbon-plan", {
    name: "Lisbon long weekend", destination: "Lisbon, Portugal", startDate: "2027-06-10", endDate: "2027-06-13",
    members: LISBON_MEMBERS, owner: account.id, passes: [["Maya", "LX Factory"], ["Alex", "Castelo de Sao Jorge"]],
  }, LISBON_CARDS, LISBON_CHAT);
  check(await db.from("member_activity").insert([
    { trip_id: lisbon.trip.id, member: "Alex", joined_at: ago(500), last_seen_at: ago(2), chat_read_at: ago(2) },
    { trip_id: lisbon.trip.id, member: "Maya", joined_at: ago(400), last_seen_at: ago(90), chat_read_at: ago(90) },
  ]));

  console.log(`Seeded the demo organizer ${DEMO_ACCOUNT.email} with 2 trips (demo-tokyo is planned: ${Object.keys(placed).length} ideas placed).`);
}

// "tokyo" is the shared demo trip. "tokyo-template" is a clean copy that no
// page opens: each visitor's private demo is copied from it (see /api/demo).
// Then the demo organizer account and its two trips.
seedTokyo("tokyo", "tokyo-plan")
  .then(() => seedTokyo("tokyo-template", "tokyo-template-plan"))
  .then(() => seedOrganizer())
  .catch((error) => {
    console.error("Seeding failed:", error.message);
    process.exit(1);
  });
