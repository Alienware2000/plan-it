// What a pasted link points to, in words the model can read. Server only.
//
// A link can be a post, an account, a map pin, or any page at all: a
// restaurant's own site, a "best of" article, a booking page. In order:
//   1. a short link is followed to the full address
//   2. sites with a public preview (TikTok, YouTube, Reddit, X) are asked for it
//   3. map links and accounts say what they are in their own address
//   4. any other page is opened and its title, headings and text are read
//   5. when a page will not open, the words in its address often still name
//      the place ("Restaurant_Review-Cervejaria_Ramiro-Lisbon")
//
// Instagram and Facebook show nothing without signing in, so we do not open
// their pages: only the account or place named in the address is used. For a
// post, the chat asks what the place is called (or for a screenshot of it).

import { fullLink, linkSource } from "./links.js";
import { safeGet } from "./safe-get.js";

const MOST_LINKS = 8;
const MOST_TEXT = 5000;   // characters of a page passed on
const SHORT_HOSTS = /^(maps\.app\.goo\.gl|goo\.gl|g\.co|share\.google|(vm|vt)\.tiktok\.com|pin\.it|redd\.it|fb\.me|bit\.ly|tinyurl\.com|t\.co|a\.co|abnb\.me|maps\.apple)$/i;

// ---------- small helpers ----------

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', hellip: "...", eacute: "é", egrave: "è", agrave: "à", aacute: "á", atilde: "ã", ccedil: "ç", oacute: "ó", otilde: "õ", iacute: "í", uacute: "ú", ntilde: "ñ", ouml: "ö", uuml: "ü", auml: "ä" };
function decode(text) {
  return String(text || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? whole;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : " ";
  });
}
const plain = (html) => decode(String(html || "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function unescaped(part) {
  try { return decodeURIComponent(part); } catch { return part; }
}

// The words in an address: ".../Cervejaria_Ramiro-Lisbon-d778.html" -> "Cervejaria Ramiro Lisbon d778"
export function wordsInAddress(link) {
  const url = new URL(link);
  const searched = ["q", "query", "name", "destination", "search_query"].map((key) => url.searchParams.get(key)).filter(Boolean);
  return [...url.pathname.split("/"), ...searched]
    .map((part) => unescaped(part.replace(/\+/g, " ")).replace(/\.(html?|php|aspx?)$/i, "").replace(/[-_.]+/g, " ").trim())
    .filter((part) => /\p{L}{3,}/u.test(part))
    .join(", ").slice(0, 300);
}

const fromAddress = (link) => {
  const words = wordsInAddress(link);
  return `Web page we could not open: ${new URL(link).hostname.replace(/^www\./, "")}${words ? `. The words in its address: ${words}` : ""}`;
};

// ---------- sites that say it in the address ----------

// Google Maps and Apple Maps: the place name and often its coordinates.
//   /maps/place/Senso-ji/@35.7147,139.7966,17z   /maps?q=Senso-ji,+Tokyo   /maps/search/ramen+shibuya
export function readMapLink(link) {
  let url = new URL(link);
  // A cookie page can stand in between; the real address is inside it.
  if (/^consent\./.test(url.hostname) && url.searchParams.get("continue")) url = new URL(url.searchParams.get("continue"));
  const words = (part) => unescaped(String(part || "").replace(/\+/g, " ")).trim();
  const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url.href) || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(url.href);
  const pin = /^(-?\d+\.\d+),\s*(-?\d+\.\d+)$/.exec(url.searchParams.get("ll") || url.searchParams.get("coordinate") || "") || at;
  const named = words(/\/maps\/place\/([^/@?]+)/.exec(url.href)?.[1] || /\/maps\/search\/([^/@?]+)/.exec(url.href)?.[1])
    || ["name", "q", "query", "address", "daddr", "destination"].map((key) => url.searchParams.get(key)).find((value) => value && !/^-?\d+\.\d+,/.test(value))
    || words(/\/maps\/dir\/(?:[^/]*\/)+?([^/@?]+)\/?(?:@|$|\?)/.exec(url.href)?.[1]);
  const where = pin ? ` (at ${pin[1]}, ${pin[2]})` : "";
  if (named) return `Map link to: ${named}${where}`;
  const bare = /^(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(url.searchParams.get("q") || "") || pin;
  return bare ? `Map link to the spot at ${bare[1]}, ${bare[2]}` : null;
}

// Instagram and Facebook: an account or a tagged place is named in the address.
export function readSocialLink(link) {
  const url = new URL(link);
  const source = linkSource(link);
  const parts = url.pathname.split("/").filter(Boolean).map(unescaped);
  const place = /\/explore\/locations\/\d+\/([^/]+)/.exec(url.pathname)?.[1] || /\/(?:pages|places)\/(?:[^/]+\/)*?([^/]*[a-z][^/]*)/i.exec(url.pathname)?.[1];
  if (place) return `${source} page of the place: ${unescaped(place).replace(/-\d{5,}$/, "").replace(/[-_]+/g, " ")}`;
  if (parts[0] === "explore" && parts[1] === "tags" && parts[2]) return `${source} hashtag: #${parts[2]}`;
  if (parts[0] === "stories" && parts[1] && parts[1] !== "highlights") return `${source} story by the account @${parts[1]}`;
  // One word on its own is an account. Anything deeper is a post, which we cannot see.
  const notAccounts = ["p", "reel", "reels", "tv", "share", "watch", "groups", "events", "stories", "explore", "photo", "photo.php", "permalink.php", "story.php", "profile.php", "marketplace", "accounts"];
  if (parts.length === 1 && !notAccounts.includes(parts[0].toLowerCase())) return `${source} account: @${parts[0]} (the account's own page; if it belongs to a restaurant, shop, hotel or sight, that is the place)`;
  return null;
}

// ---------- sites with a public preview ----------

const PREVIEW = {
  TikTok: (link) => `https://www.tiktok.com/oembed?url=${encodeURIComponent(link.replace(/\/photo\/(\d+)/, "/video/$1"))}`,
  YouTube: (link) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`,
  Reddit: (link) => `https://www.reddit.com/oembed?url=${encodeURIComponent(link)}`,
  "x.com": (link) => `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(link)}`,
  "twitter.com": (link) => `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(link)}`,
};

async function readPreview(source, link) {
  const { status, body } = await safeGet(PREVIEW[source](link), { ms: 5000 });
  if (status !== 200) return null;
  const preview = JSON.parse(body.toString("utf8"));
  const words = preview.title || (source === "Reddit" ? "" : plain(preview.html));
  const image = source === "TikTok" && preview.thumbnail_url ? await downloadPicture(preview.thumbnail_url) : null;
  if (!words && !image) return null;
  return { line: words ? `${source} post by ${preview.author_name || "someone"}: ${plain(words)}` : null, image };
}

// Downloads a small picture and returns it as a data URL, or null.
async function downloadPicture(address) {
  try {
    const { status, type, body } = await safeGet(address, { ms: 4000 });
    return status === 200 ? asPicture(type, body) : null;
  } catch {
    return null;
  }
}
function asPicture(type, body) {
  const kind = /^image\/(jpeg|png|webp|gif)/.exec(type)?.[0];
  return kind && body.length < 1_900_000 ? `data:${kind};base64,${body.toString("base64")}` : null;
}

// ---------- any other page ----------

// A page that is only a "prove you are human" or "not found" notice.
const NOT_THE_PAGE = /^(just a moment|attention required|access (to this page has been )?denied|are you a robot|robot or human|pardon our interruption|security check|verify(ing)? you|please wait|(error )?40[034]|page not found|not found|forbidden|log ?in|sign ?in)/i;

// The names and addresses a page gives to search engines (JSON-LD).
function readStructured(html) {
  const found = [];
  const visit = (item, depth = 0) => {
    if (!item || typeof item !== "object" || depth > 6 || found.length >= 40) return;
    if (Array.isArray(item)) return item.forEach((one) => visit(one, depth + 1));
    const type = [].concat(item["@type"] || []).join(" ");
    if (typeof item.name === "string" && !/WebSite|WebPage|Person|ImageObject|Breadcrumb|Organization$/.test(type) && type) {
      const a = item.address;
      const address = typeof a === "string" ? a : a ? [a.streetAddress, a.addressLocality, a.addressCountry?.name || a.addressCountry].filter((part) => typeof part === "string").join(", ") : "";
      found.push(`${type}: ${plain(item.name)}${address ? `, ${plain(address)}` : ""}`);
    }
    for (const value of Object.values(item)) visit(value, depth + 1);
  };
  for (const [, json] of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { visit(JSON.parse(json)); } catch { /* badly written: skip it */ }
  }
  return [...new Set(found)];
}

// The useful words of a page: title, summary, named places, headings, text.
export function readPage(html) {
  const meta = (name) => {
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
      if (!new RegExp(`(?:name|property)\\s*=\\s*["']?${name}["'\\s/>]`, "i").test(tag)) continue;
      const content = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (content) return plain(content[1] ?? content[2]);
    }
    return "";
  };
  const title = meta("og:title") || plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]);
  const about = meta("og:description") || meta("description");
  const structured = readStructured(html);
  const body = html.replace(/<(script|style|noscript|svg|nav|footer|header|form|template|iframe)\b[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const headings = [...new Set([...body.matchAll(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(([, , words]) => plain(words)).filter((words) => words.length > 2 && words.length < 140))].slice(0, 60);
  const main = /<(main|article)\b[\s\S]*<\/\1>/i.exec(body)?.[0] || /<body\b[\s\S]*/i.exec(body)?.[0] || "";
  const blocked = NOT_THE_PAGE.test(title) || (!title && !about && headings.length === 0);
  const text = [
    title && `Title: ${title}`,
    about && `Summary: ${about.slice(0, 500)}`,
    structured.length > 0 && `Named on the page: ${structured.join("; ").slice(0, 1500)}`,
    headings.length > 0 && `Headings: ${headings.join(" | ").slice(0, 2200)}`,
    `Text: ${plain(main).slice(0, 2000)}`,
  ].filter(Boolean).join("\n").slice(0, MOST_TEXT);
  return { blocked, text };
}

// ---------- all together ----------

// One link. Returns { line, image } or null when nothing could be learned.
async function describeLink(pasted) {
  let link = fullLink(pasted);
  let opened = null;
  if (SHORT_HOSTS.test(new URL(link).hostname) || /tiktok\.com\/t\/|reddit\.com\/r\/[^/]+\/s\//.test(link)) {
    // Only the full address is wanted, so stop as soon as the short host is left behind.
    try {
      opened = await safeGet(link, { ms: 5000, stopAt: (url) => !SHORT_HOSTS.test(url.hostname) && !/\/t\/|\/s\//.test(url.pathname) });
      link = opened.url;
    } catch (error) {
      console.warn("Could not follow a short link:", error.message);
      return null;
    }
  }
  const source = linkSource(link);

  if (source === "Google Maps" || source === "Apple Maps" || /^consent\.google/.test(new URL(link).hostname)) return { line: readMapLink(link) };
  if (source === "Instagram" || source === "Facebook") return { line: readSocialLink(link) };
  // An account's own page, not a post.
  const account = /(?:tiktok|youtube)\.com\/@([\w.-]+)\/?(?:\?|$)/.exec(link)?.[1];
  if (account) return { line: `${source} account: @${account} (the account's own page; if it belongs to a restaurant, shop, hotel or sight, that is the place)` };
  if (PREVIEW[source]) {
    const preview = await readPreview(source, link).catch(() => null);
    if (preview) return preview;
    if (source === "TikTok") {
      // A hashtag or a "discover" page: its address names it.
      return { line: /\/(video|photo)\//.test(link) ? null : fromAddress(link) };
    }
    return { line: fromAddress(link) };
  }

  try {
    const page = await safeGet(link);
    const picture = asPicture(page.type, page.body);
    if (picture) return { line: null, image: picture };
    if (page.status === 200 && /html/.test(page.type)) {
      const { blocked, text } = readPage(page.body.toString("utf8"));
      if (!blocked) return { line: `Web page ${linkSource(page.url)}, address ${page.url.slice(0, 200)}\n${text}` };
    }
    if (page.status === 404 || page.status === 410) return { line: "Web page that does not exist (any more). Nothing is known about it." };
    // (The address that was sent, not wherever a site that turned us away went.)
    return { line: fromAddress(link) };
  } catch (error) {
    console.warn(`Could not open ${new URL(link).hostname}:`, error.message);
    return { line: fromAddress(link) };
  }
}

// What the pasted links point to, for the model to read:
//   text   what could be learned about each link
//   image  the picture of the first link that has one, or null
export async function describeLinks(links) {
  const found = await Promise.all(links.slice(0, MOST_LINKS).map((link) => describeLink(link).catch(() => null)));
  return {
    text: found.map((item) => item?.line).filter(Boolean).join("\n\n"),
    image: found.find((item) => item?.image)?.image || null,
  };
}
