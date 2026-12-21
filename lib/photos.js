// Finds a good photo of a place.
//
//   1. Collect a few candidate photos from Wikipedia and Wikimedia Commons.
//      Both are free, need no key, and only hold photos licensed for reuse.
//   2. Ask Claude to look at them and choose the most fitting one
//      (see photo-pick.js). Without a Claude key, the first candidate is used.
//
// findPhoto({ name, category, note }, "Tokyo, Japan") -> { url, page } or null
//   url   a photo about 900 pixels wide
//   page  where the photo comes from, for the credit link
//
// (When a Google Places key is set, Google's photo is used instead: see places.js.)
//
// Wikipedia allows only a few lookups a minute without an account. One
// place at a time is fine; a burst gets refused for a while. So the lookups
// wait in line (one place at a time, whoever asks), a refusal is tried once
// more after a short wait, and a card that still has no photo is tried again
// later (see addPhotos and topUpPhotos in ideas.js).

import { pickBestPhoto } from "./photo-pick.js";

// Wikipedia asks every app to say who it is and where to find it.
const HEADERS = { "User-Agent": "PlanIt/1.0 (https://plan-it-mu-ten.vercel.app; student trip-planning project)" };
const PHOTO_TYPES = /\.(jpe?g|png|webp)$/i;
const MAX_CANDIDATES = 6;

// The words of a name that matter: lower case, no accents, no tiny words.
function keyWords(text) {
  return text
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9 ]/g, " ")
    .split(" ")
    .filter((word) => word.length > 2);
}

// True when a result's title is about the place we asked for: it contains
// every key word of the place's name. This stops "Uobei Shibuya" from
// getting a photo of Shibuya in general.
function matches(title, name) {
  const titleWords = keyWords(title).join(" ");
  const nameWords = keyWords(name);
  return nameWords.length > 0 && nameWords.every((word) => titleWords.includes(word));
}

// A looser check for when nothing matches fully: the title has the first
// word of the name, which is usually the place itself ("Shimokitazawa
// thrifting" may use a photo of Shimokitazawa).
function nearlyMatches(title, name) {
  const first = keyWords(name)[0];
  return Boolean(first) && keyWords(title).join(" ").includes(first);
}

async function ask(site, params) {
  const url = `https://${site}/w/api.php?${new URLSearchParams({ format: "json", origin: "*", ...params })}`;
  const once = async () => {
    const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(4000) });
    // The search also refuses with a normal "200 OK" whose body is an error
    // ("Search is currently too busy"). Read as it stands that looks like
    // "no results", and a well known place would end up with no photo.
    const result = response.ok ? await response.json() : null;
    return { response, result, refused: response.status === 429 || Boolean(result?.error) };
  };
  let answer = await once();
  if (answer.refused) {
    // Wait as long as the site asks (at most 12 seconds) and try once more.
    const wait = Math.min(Number(answer.response.headers.get("retry-after")) || 3, 12);
    await new Promise((done) => setTimeout(done, wait * 1000));
    answer = await once();
  }
  if (!answer.response.ok) throw new Error(`${site} answered ${answer.response.status}`);
  if (answer.result.error) throw new Error(`${site} said "${answer.result.error.info || answer.result.error.code}"`);
  return answer.result;
}

// The results of a search, best match first.
function inOrder(result) {
  return Object.values(result.query?.pages || {}).sort((a, b) => a.index - b.index);
}

// Full matches first, then near matches.
function bestFirst(items, name) {
  const full = items.filter((item) => matches(item.title, name));
  const near = items.filter((item) => !matches(item.title, name) && nearlyMatches(item.title, name));
  return [...full, ...near];
}

// The main photo of the Wikipedia article about the place.
async function fromWikipedia(query, name, city) {
  const result = await ask("en.wikipedia.org", {
    action: "query", generator: "search", gsrsearch: `${query} ${city}`, gsrlimit: "5",
    prop: "pageimages|info", piprop: "thumbnail", pithumbsize: "900", inprop: "url",
  });
  const withPhoto = inOrder(result).filter((p) => p.thumbnail && PHOTO_TYPES.test(p.thumbnail.source));
  return bestFirst(withPhoto, name).slice(0, 1).map((p) => ({ url: p.thumbnail.source, page: p.fullurl }));
}

// Photos on Wikimedia Commons whose title names the place.
async function fromCommons(query, name, city) {
  const result = await ask("commons.wikimedia.org", {
    action: "query", generator: "search", gsrsearch: `${query} ${city}`, gsrnamespace: "6", gsrlimit: "20",
    prop: "imageinfo", iiprop: "url|size", iiurlwidth: "900",
  });
  // Skip very tall photos: they crop badly on a card.
  const usable = inOrder(result).filter((p) => {
    const info = p.imageinfo?.[0];
    return info && PHOTO_TYPES.test(p.title) && info.width >= info.height * 0.6;
  });
  return bestFirst(usable, name).map((p) => ({ url: p.imageinfo[0].thumburl, page: p.imageinfo[0].descriptionurl }));
}

// Downloads a small copy of a photo for Claude to look at.
async function download(photo) {
  try {
    const small = photo.url.replace(/\/\d+px-/, "/330px-");
    const response = await fetch(small, { headers: HEADERS, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const mediaType = (response.headers.get("content-type") || "").split(";")[0];
    if (!["image/jpeg", "image/png", "image/webp"].includes(mediaType)) return null;
    return { ...photo, mediaType, data: Buffer.from(await response.arrayBuffer()).toString("base64") };
  } catch {
    return null;
  }
}

// Searches both sites for `query` and keeps the photos whose titles fit `name`.
async function collect(query, name, city) {
  const found = await Promise.allSettled([fromWikipedia(query, name, city), fromCommons(query, name, city)]);
  for (const result of found) {
    if (result.status === "rejected") console.warn(`Photo search failed for ${name}:`, result.reason?.message);
  }
  return found.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}

// One place at a time: every lookup waits for the one before it, so two
// imports running together cannot add up to a burst.
let line = Promise.resolve();

export function findPhoto(place, destination) {
  const turn = line.then(() => lookUpPhoto(place, destination));
  line = turn.catch(() => null);
  return turn;
}

async function lookUpPhoto(place, destination) {
  const city = (destination || "").split(",")[0].trim();
  try {
    // 1. Candidates. If one of the two sites fails, use what the other gave.
    let candidates = await collect(place.name, place.name, city);
    // Nothing for the full name ("Shimokitazawa thrifting"): search for its first word alone.
    const firstWord = place.name.trim().split(/\s+/)[0];
    if (candidates.length === 0 && firstWord !== place.name.trim()) candidates = await collect(firstWord, place.name, city);
    const unique = candidates.filter((photo, i) => candidates.findIndex((other) => other.url === photo.url) === i);
    if (unique.length === 0) return null;

    // 2. Let Claude choose.
    const seen = (await Promise.all(unique.slice(0, MAX_CANDIDATES).map(download))).filter(Boolean);
    if (seen.length === 0) return { url: unique[0].url, page: unique[0].page };
    let best = 0;
    try {
      best = await pickBestPhoto(place, seen);
    } catch (error) {
      console.warn(`Could not choose a photo for ${place.name}:`, error.message);
    }
    return best === -1 ? null : { url: seen[best].url, page: seen[best].page };
  } catch (error) {
    console.warn(`Photo lookup failed for ${place.name}:`, error.message);
    return null; // no photo is fine: the card shows a small map
  }
}
