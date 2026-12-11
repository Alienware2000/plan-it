// Helpers for links people paste. We never open TikTok or Instagram pages.
// We only use what the link itself says, plus TikTok's public preview
// endpoint (oEmbed), which returns the caption a chat app would show.

const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;

export function findLinks(text) {
  return (text || "").match(URL_PATTERN) || [];
}

export function withoutLinks(text) {
  return (text || "").replace(URL_PATTERN, " ").replace(/\s+/g, " ").trim();
}

// "https://www.tiktok.com/@x/video/1" -> "TikTok"
export function linkSource(link) {
  let host = "";
  try {
    host = new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
  if (host.includes("tiktok")) return "TikTok";
  if (host.includes("instagram")) return "Instagram";
  if (host.includes("google") || host === "goo.gl" || host === "maps.app.goo.gl") return "Google Maps";
  if (host.includes("youtube") || host === "youtu.be") return "YouTube";
  if (host.includes("reddit")) return "Reddit";
  return host;
}

// A full Google Maps link carries the place name and often its coordinates:
// https://www.google.com/maps/place/Senso-ji/@35.7147,139.7966,17z
function readMapsLink(link) {
  const name = /\/maps\/place\/([^/@?]+)/.exec(link)?.[1];
  if (!name) return null;
  const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(link);
  const where = at ? ` (at ${at[1]}, ${at[2]})` : "";
  return `Google Maps place: ${decodeURIComponent(name.replace(/\+/g, " "))}${where}`;
}

async function readTikTokPreview(link) {
  const response = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(link)}`, {
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const preview = await response.json();
  if (!preview.title) return null;
  return `TikTok by ${preview.author_name || "someone"}, caption: ${preview.title}`;
}

// One line per link describing what it points to, for the model to read.
export async function describeLinks(links) {
  const lines = await Promise.all(
    links.slice(0, 8).map(async (link) => {
      try {
        const source = linkSource(link);
        if (source === "Google Maps") return readMapsLink(link);
        if (source === "TikTok") return await readTikTokPreview(link);
      } catch {
        // A preview is a bonus. Carry on without it.
      }
      return null;
    })
  );
  return lines.filter(Boolean).join("\n");
}
