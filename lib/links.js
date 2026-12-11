// Helpers for links people paste. We never open TikTok or Instagram pages.
// We only use what the link itself says, plus TikTok's public preview
// endpoint (oEmbed), which returns the caption and cover picture a chat app
// would show. Instagram has no public preview, so its links cannot be read.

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
  if (!preview.title && !preview.thumbnail_url) return null;
  return {
    line: preview.title ? `TikTok by ${preview.author_name || "someone"}, caption: ${preview.title}` : null,
    image: preview.thumbnail_url ? await downloadPicture(preview.thumbnail_url) : null,
  };
}

// Downloads a small picture and returns it as a data URL, or null.
async function downloadPicture(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 1_000_000) return null;
    return `data:${type.split(";")[0]};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

// What the pasted links point to, for the model to read:
//   text   one line per link we could read
//   image  the cover picture of the first TikTok that has one, or null
export async function describeLinks(links) {
  const found = await Promise.all(
    links.slice(0, 8).map(async (link) => {
      try {
        const source = linkSource(link);
        if (source === "Google Maps") return { line: readMapsLink(link) };
        if (source === "TikTok") return await readTikTokPreview(link);
      } catch {
        // A preview is a bonus. Carry on without it.
      }
      return null;
    })
  );
  return {
    text: found.map((item) => item?.line).filter(Boolean).join("\n"),
    image: found.find((item) => item?.image)?.image || null,
  };
}
