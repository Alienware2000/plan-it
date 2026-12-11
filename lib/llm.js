// The one place that talks to a language model.
// Give it a message (text and maybe a screenshot); it returns a list of places.
// Swap providers with LLM_PROVIDER ("gemini" or "meta") and LLM_API_KEY.

import { CATEGORIES } from "./cards";

function buildPrompt({ text, destination, extraContext }) {
  return `You turn messages from a group chat into trip ideas.
The group is planning a trip to ${destination}.

Read the message below (and the image, if there is one) and list every real
place or activity it suggests. One message can hold several. If it holds none,
return an empty list. Do not invent places that the message does not point to.

Return JSON only, in this shape:
{"places":[{
  "name": "the place's proper name",
  "note": "one short sentence on what it is, at most 12 words",
  "area": "neighbourhood or district",
  "address": "street address if you know it, else empty",
  "lat": 0.0, "lng": 0.0,
  "category": "one of: ${CATEGORIES.join(", ")}",
  "budget": "one of: free, $, $$, $$$",
  "duration_min": 90,
  "open": "HH:MM or empty if unknown",
  "close": "HH:MM or empty if unknown"
}]}

duration_min is how long a visit usually takes. lat and lng are your best
estimate for the place in ${destination}; use null if you really cannot tell.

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

async function askGemini(prompt, image) {
  const model = process.env.LLM_MODEL || "gemini-2.5-flash";
  const parts = [{ text: prompt }];
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.data } });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.LLM_API_KEY },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(25000),
    }
  );
  if (!response.ok) throw new Error(`Gemini answered ${response.status}: ${await response.text()}`);
  const body = await response.json();
  return body.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
}

// Meta's Model API speaks the same format as OpenAI's chat completions.
async function askMeta(prompt, image) {
  const baseUrl = process.env.LLM_BASE_URL || "https://api.llama.com/compat/v1";
  const model = process.env.LLM_MODEL || "Llama-4-Maverick-17B-128E-Instruct-FP8";
  const content = [{ type: "text", text: prompt }];
  if (image) {
    content.push({ type: "image_url", image_url: { url: `data:${image.mime};base64,${image.data}` } });
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_API_KEY}` },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content }],
      response_format: { type: "json_object" },
      temperature: 0.2,
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`Meta answered ${response.status}: ${await response.text()}`);
  const body = await response.json();
  return body.choices?.[0]?.message?.content || "";
}

export function llmIsConfigured() {
  return Boolean(process.env.LLM_API_KEY);
}

// Returns a list of place objects (see the prompt for their shape).
// Throws if the model is not set up, fails, or answers with something unreadable.
export async function extractPlaces({ text, imageDataUrl, destination, extraContext }) {
  if (!llmIsConfigured()) throw new Error("LLM_API_KEY is not set");

  const prompt = buildPrompt({ text, destination, extraContext });
  const image = splitDataUrl(imageDataUrl);
  const provider = (process.env.LLM_PROVIDER || "gemini").toLowerCase();
  const answer = provider === "meta" ? await askMeta(prompt, image) : await askGemini(prompt, image);

  // Models sometimes wrap JSON in ``` fences; keep only the outermost { ... }.
  const json = answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1);
  const parsed = JSON.parse(json);
  return Array.isArray(parsed.places) ? parsed.places : [];
}
