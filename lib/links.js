// Finding the links in a message, and naming them. Safe to import anywhere.
// (Reading what a link points to happens on the server, in lib/link-preview.js.)

// "https://...", and links pasted without the front part: "www.timeout.com/x",
// "instagram.com/x", "maps.app.goo.gl/x".
const URL_PATTERN = /(?:https?:\/\/|www\.|(?<![\w@.-])(?:[a-z0-9-]+\.)*(?:tiktok|instagram|youtube|facebook|google|pinterest|tripadvisor|reddit|yelp|airbnb|booking|timeout)\.com\/|(?<![\w@.-])(?:maps\.app\.goo\.gl|goo\.gl|youtu\.be|pin\.it|fb\.me|redd\.it|share\.google|g\.co)\/)[^\s<>"']+/gi;

// Links exactly as they were typed. A full stop or bracket right after a link
// belongs to the sentence, not to the link.
export function findLinks(text) {
  return ((text || "").match(URL_PATTERN) || []).map((link) => {
    let end = link.replace(/[.,;:!?…*~]+$/, "");
    // "(see https://x.com/a)" loses the bracket; ".../Tram_(Lisbon)" keeps it.
    while (/[)\]}]$/.test(end) && !/[([{]/.test(end)) end = end.slice(0, -1).replace(/[.,;:!?]+$/, "");
    return end;
  });
}

// "www.timeout.com/x" -> "https://www.timeout.com/x"
export function fullLink(link) {
  return /^https?:\/\//i.test(link) ? link : `https://${link}`;
}

export function withoutLinks(text) {
  let rest = text || "";
  for (const link of findLinks(text)) rest = rest.replace(link, " ");
  return rest.replace(/\s+/g, " ").trim();
}

// "https://www.tiktok.com/@x/video/1" -> "TikTok"
export function linkSource(link) {
  let url;
  try {
    url = new URL(fullLink(link));
  } catch {
    return "Link";
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const is = (...names) => names.some((name) => host === name || host.endsWith(`.${name}`));
  if (is("tiktok.com")) return "TikTok";
  if (is("instagram.com", "instagr.am")) return "Instagram";
  if (host === "maps.app.goo.gl" || host === "goo.gl" || /^maps\.google\./.test(host) || (/(^|\.)google\.[a-z.]+$/.test(host) && url.pathname.startsWith("/maps"))) return "Google Maps";
  if (host === "maps.apple.com" || host === "maps.apple") return "Apple Maps";
  if (/(^|\.)google\.[a-z.]+$/.test(host) || host === "share.google" || host === "g.co") return "Google";
  if (is("youtube.com") || host === "youtu.be") return "YouTube";
  if (is("reddit.com") || host === "redd.it") return "Reddit";
  if (/(^|\.)pinterest\.[a-z.]+$/.test(host) || host === "pin.it") return "Pinterest";
  if (is("facebook.com") || host === "fb.me" || host === "fb.watch") return "Facebook";
  if (/(^|\.)tripadvisor\.[a-z.]+$/.test(host)) return "Tripadvisor";
  return host;
}
