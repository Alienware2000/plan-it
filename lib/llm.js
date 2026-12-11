// The one place that talks to a language model (Claude, through Anthropic's SDK).
// Give it a message (text and maybe a screenshot); it returns a list of places.
// The key is read from ANTHROPIC_API_KEY.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { CATEGORIES } from "./cards";

const MODEL = "claude-haiku-5-5";

// The exact shape Claude must answer in. The API enforces it, so the answer
// always parses.
const PlacesSchema = z.object({
  places: z.array(
    z.object({
      name: z.string().describe("The place's own name and nothing else: no notes, no brackets"),
      note: z.string().describe("One short sentence on what it is, at most 12 words"),
      area: z.string().describe("Neighbourhood or district"),
      address: z.string().describe("Street address if known, else an empty string"),
      lat: z.number().nullable().describe("Best estimate of the latitude, or null"),
      lng: z.number().nullable().describe("Best estimate of the longitude, or null"),
      category: z.enum(CATEGORIES),
      budget: z.enum(["free", "$", "$$", "$$$"]),
      duration_min: z.number().describe("How many minutes a visit usually takes"),
      open: z.string().describe("Usual opening time as HH:MM (24 hour), or an empty string if unknown"),
      close: z.string().describe("Usual closing time as HH:MM (24 hour), or an empty string if unknown"),
    })
  ),
});

function buildPrompt({ text, destination, extraContext }) {
  return `You turn messages from a group chat into trip ideas.
The group is planning a trip to ${destination}.

Read the message below (and the image, if there is one) and list every real
place or activity it suggests. One message can hold several. If it holds none
(small talk, a question, a reaction), return an empty list. Do not invent
places that the message does not point to.

Message:
"""
${text || "(no text, see image)"}
"""
${extraContext ? `\nWhat the pasted links show:\n${extraContext}\n` : ""}`;
}

// "data:image/jpeg;base64,AAAA" -> { mime: "image/jpeg", data: "AAAA" }
function splitDataUrl(dataUrl) {
  const match = /^data:(.+?);base64,(.+)$/.exec(dataUrl || "");
  return match ? { mime: match[1], data: match[2] } : null;
}

let client;

// Returns a list of place objects (see PlacesSchema for their shape).
// Throws if there is no key, the request fails, or Claude declines.
export async function extractPlaces({ text, imageDataUrl, destination, extraContext }) {
  // Give up after 25 seconds so the chat never hangs; the caller falls back to a plain card.
  if (!client) client = new Anthropic({ timeout: 25_000, maxRetries: 1 });

  const content = [];
  const image = splitDataUrl(imageDataUrl);
  if (image) {
    content.push({ type: "image", source: { type: "base64", media_type: image.mime, data: image.data } });
  }
  content.push({ type: "text", text: buildPrompt({ text, destination, extraContext }) });

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    output_config: {
      effort: "low", // a quick read is enough here, and keeps the chat feeling fast
      format: zodOutputFormat(PlacesSchema),
    },
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude declined to read this message");
  if (!response.parsed_output) throw new Error(`Claude's answer could not be read (${response.stop_reason})`);
  return response.parsed_output.places;
}
