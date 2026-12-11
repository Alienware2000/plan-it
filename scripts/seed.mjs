// Fills the database with the demo trip: Tokyo, 5 days, 4 friends, 34 cards.
// Run it with:  npm run seed
// Running it again wipes the demo trip and starts it fresh.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { findPhoto } from "../lib/photos.js";

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { persistSession: false },
});

const MEMBERS = ["Alex", "Maya", "Jordan", "Sarah"];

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

async function loadPhotos() {
  const photos = existsSync(PHOTO_FILE) ? JSON.parse(readFileSync(PHOTO_FILE, "utf8")) : {};
  const missing = CARDS.filter((row) => !photos[row[0]]);
  for (const [name, note, , , , , category] of missing) {
    const photo = await findPhoto({ name, note, category }, "Tokyo, Japan");
    if (photo) photos[name] = photo;
    console.log(photo ? `Found a photo for ${name}` : `No photo for ${name}`);
    await new Promise((done) => setTimeout(done, 9000)); // the photo site allows only a few lookups a minute
  }
  if (missing.length > 0) writeFileSync(PHOTO_FILE, JSON.stringify(photos, null, 2) + "\n");
  return photos;
}

// Writes one copy of the demo trip under the given id.
async function seed(TRIP_ID, shareId) {
  const photos = await loadPhotos();
  check(await db.from("trips").delete().eq("id", TRIP_ID));
  check(
    await db.from("trips").insert({
      id: TRIP_ID,
      name: "Tokyo with the group",
      destination: "Tokyo, Japan",
      start_date: "2027-05-14",
      end_date: "2027-05-18",
      members: MEMBERS,
      organizer: MEMBERS[0],
      share_id: shareId,
    })
  );

  const now = Date.now();
  const cards = check(
    await db
      .from("cards")
      .insert(
        CARDS.map(([name, note, area, address, lat, lng, category, budget, duration_min, hours, suggested_by, source_link], i) => ({
          trip_id: TRIP_ID,
          name, note, area, address, lat, lng, category, budget, duration_min, hours, suggested_by, source_link,
          source_kind: "seed",
          image_url: photos[name]?.url || null,
          image_page: photos[name]?.page || null,
          verified: true,
          created_at: new Date(now - (CARDS.length - i) * 3600_000).toISOString(),
        }))
      )
      .select()
  );
  const idOf = Object.fromEntries(cards.map((card) => [card.name, card.id]));

  const votes = CARDS.flatMap((row) => row[12].map((member) => ({ card_id: idOf[row[0]], member, liked: true })));
  check(await db.from("votes").insert(votes));

  check(
    await db.from("messages").insert(
      CHAT.map(([sender, text, cardName], i) => ({
        trip_id: TRIP_ID,
        sender,
        text,
        status: "done",
        card_ids: [idOf[cardName]],
        created_at: new Date(now - (CHAT.length - i) * 1800_000).toISOString(),
      }))
    )
  );

  console.log(`Seeded "${TRIP_ID}": ${cards.length} cards, ${votes.length} votes, ${CHAT.length} chat messages.`);
}

// "tokyo" is the shared demo trip. "tokyo-template" is a clean copy that no
// page opens: each visitor's private demo is copied from it (see /api/demo).
seed("tokyo", "tokyo-plan").then(() => seed("tokyo-template", "tokyo-template-plan")).catch((error) => {
  console.error("Seeding failed:", error.message);
  process.exit(1);
});
