// Makes the PDF of the plan (Export, "PDF"). Browser only.
//
// Page 1 is a cover: the trip's name and dates, how many stops over how many
// days, who is going, and a map of the whole trip with every stop a numbered
// dot in its day's colour. The pages after it list the plan day by day: time,
// place, address, the travel between stops, and reservations marked.
//
// The words come from lib/plan-summary.js, the same summary the group chat
// post uses. The PDF library (jspdf) is only loaded when a PDF is asked for.

import { listNames } from "./people";
import { MAP_CREDIT, makeExportMap, mapItems } from "./plan-export-map";
import { pdfWriter, tidy } from "./plan-pdf-text";
import { fileStem, planSummary } from "./plan-summary";

// The page: A4 upright, measured in points (72 to an inch).
const PAGE = { width: 595.28, height: 841.89, margin: 40, bottom: 790 };
const WIDE = PAGE.width - PAGE.margin * 2;

// The app's colours (DESIGN.md).
const INK = "#1A1A1A";
const INK_2 = "#57544F";
const INK_3 = "#7E7A73";
const FOREST = "#0F3D2A";
const MINT = "#DCF3E2";
const STONE = "#F0EEE9";
const HAIRLINE = "#E6E3DC";
const DUSK = "#2C3C68";
const MOON = "#F4E3C1";

// Where things sit across a day's row.
const TIME_X = PAGE.margin;        // the time
const RAIL_X = PAGE.margin + 96;   // the numbered dot
const TEXT_X = PAGE.margin + 120;  // the place
const TEXT_WIDE = PAGE.width - PAGE.margin - TEXT_X;

// Reads a file from the site (the logo) as a data URL, or null if it fails.
async function loadImage(path) {
  try {
    const blob = await (await fetch(path)).blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// A picture of the whole trip on the map, as a JPEG data URL. Returns null
// when the map cannot be drawn (then the cover gets a simple sketch instead).
async function mapPicture(summary, width, height) {
  if (mapItems(summary).length === 0) return null;
  let made = null;
  try {
    made = await makeExportMap(summary, { width, height, pixelRatio: 2 });
    made.fitAll({ padding: 56 });
    await made.whenSettled(10000);
    return made.canvas.toDataURL("image/jpeg", 0.88);
  } catch {
    return null;
  } finally {
    made?.remove();
  }
}

// Builds the PDF.
//   trip, cards, days  what the Export button was given
//   shareUrl           the read-only link, printed at the foot of each page ("" to leave out)
//   onStage(words)     told what is happening, for the progress message
// Returns { blob, filename, pages }.
export async function makePlanPdf({ trip, cards, days, shareUrl = "", onStage = () => {} }) {
  const summary = planSummary(trip, cards, days);

  onStage("Drawing the map");
  const mapBox = { x: PAGE.margin, y: 286, width: WIDE, height: 424 };
  const [picture, logo, { jsPDF }] = await Promise.all([
    mapPicture(summary, Math.round(mapBox.width * 1.5), Math.round(mapBox.height * 1.5)),
    loadImage("/logo.png"),
    import("jspdf"),
  ]);

  onStage("Laying out the pages");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  doc.setProperties({ title: `${tidy(summary.name)}: the plan`, creator: "PLAN-IT" });

  // Small helpers so the drawing below reads plainly. All the words go through
  // the writer (lib/plan-pdf-text.js), which can print any alphabet.
  const writer = pdfWriter(doc);
  const font = (size, style = "normal", color = INK) => writer.font(size, style, color);
  const { lines, text } = writer;
  const dot = (x, y, radius, color) => { doc.setFillColor(color); doc.circle(x, y, radius, "F"); };

  // ---------- page 1: the cover ----------

  doc.setFillColor(FOREST);
  doc.rect(0, 0, PAGE.width, 196, "F");
  if (logo) doc.addImage(logo, "PNG", PAGE.margin, 34, 26, 26);
  font(15, "bold", "#FFFFFF");
  doc.text("plan-it", PAGE.margin + (logo ? 34 : 0), 52);
  font(9, "bold", MINT);
  doc.text("THE PLAN", PAGE.width - PAGE.margin, 50, { align: "right", charSpace: 1.2 });

  // The trip's name, as big as fits on two lines.
  let nameSize = 36;
  font(nameSize, "bold", "#FFFFFF");
  let nameLines = lines(summary.name, WIDE);
  while (nameLines.length > 2 && nameSize > 20) { nameSize -= 4; font(nameSize, "bold", "#FFFFFF"); nameLines = lines(summary.name, WIDE); }
  nameLines = nameLines.slice(0, 2);
  const nameY = nameLines.length === 1 ? 126 : 108;
  text(nameLines, PAGE.margin, nameY, { lineHeightFactor: 1.1 });
  font(12, "normal", MINT);
  const where = [summary.destination, summary.dates].filter(Boolean).join(", ");
  text(writer.shorten(where, WIDE), PAGE.margin, nameY + (nameLines.length - 1) * nameSize * 1.1 + 26);

  // How big the trip is, and who is going.
  font(18, "bold", INK);
  doc.text(summary.headline, PAGE.margin, 232);
  font(8.5, "bold", INK_3);
  doc.text("WHO IS GOING", PAGE.margin, 254, { charSpace: 0.8 });
  font(11, "normal", INK_2);
  text(writer.shorten(listNames(summary.members), WIDE - 96), PAGE.margin + 96, 254);

  // The map of the whole trip, with rounded corners.
  doc.saveGraphicsState();
  doc.roundedRect(mapBox.x, mapBox.y, mapBox.width, mapBox.height, 14, 14, null);
  doc.clip();
  doc.discardPath();
  if (picture) {
    doc.addImage(picture, "JPEG", mapBox.x, mapBox.y, mapBox.width, mapBox.height);
  } else {
    drawSketch(doc, summary, mapBox, font);
  }
  doc.restoreGraphicsState();

  // Under the map: which colour is which day.
  let keyX = PAGE.margin;
  let keyY = mapBox.y + mapBox.height + 22;
  for (const day of summary.days) {
    const label = tidy(day.title.replace(/^(\w{3})\w*, (\w{3})\w* /, "$1, $2 ")); // "Fri, May 14"
    font(9.5, "normal", INK_2);
    const wide = doc.getTextWidth(label) + 30;
    if (keyX + wide > PAGE.width - PAGE.margin) { keyX = PAGE.margin; keyY += 18; }
    dot(keyX + 5, keyY - 3.2, 5, day.color);
    doc.text(label, keyX + 15, keyY);
    keyX += wide;
  }
  font(7.5, "normal", INK_3);
  if (picture) doc.text(MAP_CREDIT, PAGE.margin, keyY + 20);
  doc.text("Numbers on the map match the stops in each day's list.", PAGE.margin, keyY + (picture ? 31 : 20));

  // ---------- the days ----------

  doc.addPage();
  let y = PAGE.margin + 8;

  // Starts a new page when the next thing will not fit on this one.
  const room = (needed) => {
    if (y + needed <= PAGE.bottom) return;
    doc.addPage();
    y = PAGE.margin + 8;
  };

  // Works out what one row says and how tall it is, before drawing it.
  const measure = (item) => {
    font(12, "bold");
    const name = lines(item.name, TEXT_WIDE);
    font(9.5, "normal");
    const address = item.address ? lines(item.address, TEXT_WIDE) : [];
    const notes = item.notes ? lines(item.notes, TEXT_WIDE).slice(0, 4) : [];
    const tags = [];
    if (item.label) tags.push({ text: item.label.toUpperCase(), fill: STONE, color: INK_2 });
    if (item.reserved && item.kind !== "flight") tags.push({ text: "RESERVED", fill: MOON, color: INK });
    if (item.reserved && item.kind === "flight") tags.push({ text: "FIXED TIME", fill: MOON, color: INK });
    const height = name.length * 15 + (tags.length ? 19 : 0) + address.length * 12.5 + notes.length * 12.5 + (item.link ? 13 : 0) + 12;
    return { name, address, notes, tags, height: Math.max(height, 34) };
  };

  for (const day of summary.days) {
    const first = day.items[0] ? measure(day.items[0]).height : 24;
    room(58 + first);

    // The day's heading.
    dot(PAGE.margin + 6, y + 6.5, 6, day.color);
    font(17, "bold", INK);
    text(day.title, PAGE.margin + 20, y + 12);
    font(9.5, "normal", INK_3);
    // How many numbered rows the day has (the same count the rows below show).
    const count = day.count;
    const counted = count > 0 ? `${count} ${count === 1 ? "stop" : "stops"}` : day.items.length === 0 ? "Free day" : "";
    const right = [counted, day.staying ? `Staying at ${day.staying}` : ""].filter(Boolean).join(". ");
    text(writer.shorten(right, 280), PAGE.width - PAGE.margin, y + 11, { align: "right" });
    doc.setDrawColor(HAIRLINE);
    doc.setLineWidth(1);
    doc.line(PAGE.margin, y + 24, PAGE.width - PAGE.margin, y + 24);
    y += 42;

    if (day.items.length === 0) {
      font(10.5, "normal", INK_3);
      doc.text("Nothing planned. A day to wander.", PAGE.margin + 20, y);
      y += 30;
      continue;
    }

    for (const [at, item] of day.items.entries()) {
      const row = measure(item);

      // The travel from the stop before: a dotted line down the rail, and the words.
      if (item.travel) {
        room(22 + row.height);
        doc.setDrawColor(INK_3);
        doc.setLineWidth(1);
        doc.setLineDashPattern([1.5, 3], 0);
        doc.line(RAIL_X, y - 6, RAIL_X, y + 12);
        doc.setLineDashPattern([], 0);
        font(9, "normal", INK_3);
        // The travel is from the stop before. When another row sits in between
        // (a check-in sorted into the middle of the day), say where from.
        const ending = item.travelChosen ? " (chosen by the organizer)" : " (estimate)";
        const above = day.items[at - 1];
        const from = above && above.id === item.travelFromId ? "" : ` from ${item.travelFrom}`;
        const words = from ? writer.shorten(`${item.travel}${from}`, TEXT_WIDE - writer.width(ending)) : item.travel;
        text(`${words}${ending}`, TEXT_X, y + 6);
        y += 24;
      } else {
        room(row.height);
      }

      // The time on the left.
      font(11, "bold", INK);
      doc.text(item.time, TIME_X, y + 4);
      if (item.until) {
        font(9, "normal", INK_3);
        doc.text(`to ${item.until}`, TIME_X, y + 16);
      }

      // The numbered dot, matching the dot on the cover map. A check-out is
      // not a new stop, so it gets a small ring with no number.
      if (item.number) {
        dot(RAIL_X, y, 9.5, day.color);
        font(9, "bold", "#FFFFFF");
        doc.text(String(item.number), RAIL_X, y + 3.2, { align: "center" });
      } else {
        doc.setDrawColor(day.color);
        doc.setLineWidth(2);
        doc.circle(RAIL_X, y, 5.5, "S");
      }

      // The place.
      let lineY = y + 4;
      font(12, "bold", INK);
      text(row.name, TEXT_X, lineY, { lineHeightFactor: 1.25 });
      lineY += row.name.length * 15;

      if (row.tags.length) {
        let tagX = TEXT_X;
        for (const tag of row.tags) {
          font(7, "bold", tag.color);
          const wide = doc.getTextWidth(tag.text) + tag.text.length * 0.5 + 12;
          doc.setFillColor(tag.fill);
          doc.roundedRect(tagX, lineY - 9, wide, 13, 6.5, 6.5, "F");
          doc.text(tag.text, tagX + 6, lineY, { charSpace: 0.5 });
          tagX += wide + 5;
        }
        lineY += 19;
      }
      if (row.address.length) {
        font(9.5, "normal", INK_2);
        text(row.address, TEXT_X, lineY, { lineHeightFactor: 1.32 });
        lineY += row.address.length * 12.5;
      }
      if (row.notes.length) {
        font(9.5, "italic", INK_2);
        text(row.notes, TEXT_X, lineY, { lineHeightFactor: 1.32 });
        lineY += row.notes.length * 12.5;
      }
      if (item.link && /^https?:\/\//i.test(item.link)) {
        font(9.5, "normal", DUSK);
        doc.textWithLink("Open the ticket or booking link", TEXT_X, lineY, { url: item.link });
      }
      y += row.height;
    }
    y += 22;
  }

  // ---------- the foot of every page ----------

  // The trip's name on the left, the share link in the middle, the page
  // number on the right. The link and the page number are never cut, so a
  // long name is the one that gets shortened ("...") to keep them apart.
  const pages = doc.getNumberOfPages();
  const footY = PAGE.height - 28;
  const gap = 16;
  const right = PAGE.width - PAGE.margin;
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    font(8, "normal", INK_3);
    const pageWords = `Page ${page} of ${pages}`;
    const pageWide = writer.width(pageWords);
    const linkWide = shareUrl ? writer.width(shareUrl) : 0;
    const madeWith = ", made with PLAN-IT";
    const nameRoom = WIDE - pageWide - gap - (shareUrl ? linkWide + gap : 0) - writer.width(madeWith);
    const name = `${writer.shorten(summary.name, Math.max(nameRoom, 40))}${madeWith}`;
    text(name, PAGE.margin, footY);
    text(pageWords, right, footY, { align: "right" });
    if (shareUrl) {
      // In the middle of the page when that is clear of the name, else in
      // the middle of the room between the name and the page number.
      const freeFrom = PAGE.margin + writer.width(name) + gap;
      const freeTo = right - pageWide - gap;
      let linkX = (PAGE.width - linkWide) / 2;
      if (linkX < freeFrom || linkX + linkWide > freeTo) linkX = Math.max(freeFrom, (freeFrom + freeTo - linkWide) / 2);
      font(8, "normal", DUSK);
      doc.textWithLink(shareUrl, linkX, footY, { url: shareUrl });
    }
  }

  return { blob: doc.output("blob"), filename: `${fileStem(trip.name)}-plan.pdf`, pages };
}

// The stand-in for the map when it cannot be drawn (no connection, or a
// browser without WebGL): the stops as dots on a plain panel, placed by
// their real positions, so the cover still shows the shape of the trip.
function drawSketch(doc, summary, box, font) {
  doc.setFillColor(STONE);
  doc.rect(box.x, box.y, box.width, box.height, "F");
  const items = mapItems(summary);
  if (items.length === 0) {
    font(11, "normal", INK_3);
    doc.text("No stops with a place on the map yet.", box.x + box.width / 2, box.y + box.height / 2, { align: "center" });
    return;
  }
  const lats = items.map((item) => item.lat);
  const lngs = items.map((item) => item.lng);
  const south = Math.min(...lats), north = Math.max(...lats), west = Math.min(...lngs), east = Math.max(...lngs);
  // One degree of longitude is narrower than one of latitude away from the equator.
  const squeeze = Math.cos(((south + north) / 2) * Math.PI / 180);
  const pad = 44;
  const scale = Math.min((box.width - pad * 2) / Math.max((east - west) * squeeze, 0.0005), (box.height - pad * 2) / Math.max(north - south, 0.0005));
  const place = (item) => ({
    x: box.x + box.width / 2 + (item.lng - (west + east) / 2) * squeeze * scale,
    y: box.y + box.height / 2 - (item.lat - (south + north) / 2) * scale,
  });
  for (const day of summary.days) {
    const stops = day.items.filter((item) => item.onMap).map(place);
    doc.setDrawColor(day.color);
    doc.setLineWidth(1.5);
    for (let i = 1; i < stops.length; i++) doc.line(stops[i - 1].x, stops[i - 1].y, stops[i].x, stops[i].y);
  }
  for (const item of items) {
    const at = place(item);
    doc.setFillColor("#FFFFFF");
    doc.circle(at.x, at.y, 10.5, "F");
    doc.setFillColor(item.color);
    doc.circle(at.x, at.y, 9, "F");
    font(8.5, "bold", "#FFFFFF");
    doc.text(String(item.number), at.x, at.y + 3, { align: "center" });
  }
}
