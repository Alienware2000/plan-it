// Asks Claude to look at a few candidate photos of a place and choose the
// one that best shows what a visitor would actually experience there.
// The first photo that matches a name is often a poor one (a rooftop view
// of a bar district, a logo, a building at a distance).

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

const MODEL = "claude-haiku-5-5";
const Choice = z.object({ best: z.number() });

let client = null;

// place:  { name, category, note }
// photos: [{ data (base64), mediaType }]
// Returns the position of the best photo in the list, or -1 if none is good enough.
export async function pickBestPhoto(place, photos) {
  if (!client) client = new Anthropic({ timeout: 20_000, maxRetries: 1 });

  const content = [];
  photos.forEach((photo, i) => {
    content.push({ type: "text", text: `Photo ${i}:` });
    content.push({ type: "image", source: { type: "base64", media_type: photo.mediaType, data: photo.data } });
  });
  content.push({
    type: "text",
    text:
      `These are candidate photos for a card in a trip-planning app.\n` +
      `Place: ${place.name}\nKind of activity: ${place.category || "unknown"}\n` +
      (place.note ? `What friends said about it: ${place.note}\n` : "") +
      `\nChoose the photo that would make a friend want to go. It must show this place itself (not a view ` +
      `from it, and not somewhere nearby), the way a visitor experiences it, and fit the kind of activity. ` +
      `The photo will be cropped to a wide rectangle, keeping its middle. ` +
      `For nightlife, prefer a lively street-level photo at night ` +
      `over a daytime or rooftop view. For food, prefer the food or the inside of the place. For sights and ` +
      `nature, prefer a clear, attractive view. Avoid maps, logos, signs with only text, floor plans, ` +
      `construction, blurry or very dark photos, and photos that are mostly of a person.\n` +
      `Answer with the number of the best photo. Answer -1 if none of them is a decent photo of this place.`,
  });

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low", format: zodOutputFormat(Choice) },
    messages: [{ role: "user", content }],
  });
  const best = response.parsed_output?.best;
  return Number.isInteger(best) && best >= 0 && best < photos.length ? best : -1;
}
