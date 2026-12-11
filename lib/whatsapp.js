// Reads the text file WhatsApp makes with "Export chat".
// Works in the browser and on the server; it only handles text.
//
// The two phone formats look like this:
//   iPhone:   [12/31/26, 9:41:05 PM] Maya: we should do sintra
//   Android:  12/31/26, 9:41 PM - Maya: we should do sintra
// A message can run over several lines, and some lines are WhatsApp itself
// talking ("Maya added Sam", "image omitted"). Those are left out.

// Start of a message: a date, a time, then the rest of the line.
const LINE_START =
  /^\[?(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[AaPp]\.?\s?[Mm]\.?)?)\]?\s(?:-\s)?(.*)$/;

// Lines WhatsApp writes itself, in place of a real message.
const NOT_A_MESSAGE = [
  /^<?media omitted>?$/i,
  /^(image|video|audio|sticker|gif|document|contact card) omitted$/i,
  /^<attached: .+>$/i,
  /^this message was deleted\.?$/i,
  /^you deleted this message\.?$/i,
  /^null$/i,
  /^missed (voice|video) call/i,
  /messages and calls are end-to-end encrypted/i,
];

// Returns { messages, members }:
//   messages  [{ sender, text, key }] in the order they were sent
//   members   the names of everyone who wrote something, most active first
export function parseWhatsApp(fileText) {
  const messages = [];
  let current = null;

  for (const rawLine of fileText.split(/\r?\n/)) {
    // WhatsApp sprinkles invisible direction marks and odd spaces into the file.
    const marked = rawLine.includes("‎");
    const line = rawLine.replace(/[‎‏‪-‮]/g, "").replace(/[  ]/g, " ");
    const start = LINE_START.exec(line);

    if (!start) {
      // Not the start of a message, so it continues the one before.
      if (current && line.trim()) current.text += "\n" + line.trim();
      continue;
    }

    current = null;
    const rest = start[3];
    const colon = rest.indexOf(": ");
    if (colon === -1) continue; // "Maya added Sam": no sender, so not a message
    const sender = rest.slice(0, colon).trim();
    const text = rest.slice(colon + 2).trim();
    // On iPhone, WhatsApp's own lines carry an invisible mark right after the name.
    const fromWhatsApp = marked && rawLine.includes(": ‎");
    if (!sender || !text || fromWhatsApp || NOT_A_MESSAGE.some((pattern) => pattern.test(text))) continue;

    current = { sender, text, when: `${start[1]} ${start[2]}` };
    messages.push(current);
  }

  const counts = {};
  for (const message of messages) {
    counts[message.sender] = (counts[message.sender] || 0) + 1;
    message.text = message.text.replace(/<this message was edited>/gi, "").trim();
    message.key = fingerprint(`${message.when}|${message.sender}|${message.text}`);
    delete message.when;
  }
  const members = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  return { messages, members };
}

// A short, stable fingerprint of a string (so we can tell "seen this message before").
function fingerprint(text) {
  let a = 5381;
  let b = 52711;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = (a * 33) ^ code;
    b = (b * 33) ^ code;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// "WhatsApp Chat - Lisbon girls.zip" or "WhatsApp Chat with Lisbon girls.txt" -> "Lisbon girls"
export function groupNameFromFile(fileName) {
  const match = /whatsapp chat (?:-|with) (.+?)\.(?:zip|txt)$/i.exec(fileName || "");
  return match ? match[1].trim() : "";
}
