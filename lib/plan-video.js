// Records the trip being played on the map into a video file (Export,
// "Video"). Browser only.
//
// How it works: a hidden map flies from stop to stop. Many times a second the
// map is copied onto a drawing canvas, with a caption panel drawn on top (the
// day, the stop's number, its name and time, in the app's colours and
// typefaces). The browser's own recorder (MediaRecorder) films that canvas.
// Nothing is uploaded anywhere: the video is made on this device.

import { MAP_CREDIT, makeExportMap, mapItems } from "./plan-export-map";
import { fileStem, planSummary } from "./plan-summary";
import { webmWithLength } from "./webm-length";

// ---------- settings you can tune ----------

const PACE = {
  introMs: 1600,      // the whole trip, before the first stop
  flyMs: 1200,        // flying to a stop
  tilesMs: 700,       // at most this long waiting for the map to finish drawing there
  holdMs: 500,        // resting on a stop
  noPlaceMs: 1300,    // a stop with no place on the map: just its caption
  outroMs: 1400,      // the whole trip again, at the end
};
const OUTRO_FLY_MS = 1100; // pulling back from the last stop to the whole trip
const FRAMES_PER_SECOND = 30;

// About how long the video of a tour will be, in seconds. Worked out from the
// PACE numbers above, so the note under the progress bar ("about 55 seconds
// in all") always matches what the recorder really does.
function tourSeconds(tour) {
  const onMap = tour.filter(({ item }) => item.onMap).length;
  const eachOnMap = PACE.flyMs + PACE.holdMs + 100; // most stops wait about a tenth of a second for the streets to draw
  const ms = PACE.introMs + onMap * eachOnMap + (tour.length - onMap) * PACE.noPlaceMs + OUTRO_FLY_MS + PACE.outroMs;
  return Math.round(ms / 1000);
}

// The app's colours (DESIGN.md).
const INK = "#1A1A1A";
const INK_2 = "#57544F";
const INK_3 = "#7E7A73";
const FOREST = "#0F3D2A";
const MOON = "#F4E3C1";

// The kinds of video file to try, best first. MP4 plays everywhere; WebM is
// what browsers that cannot write MP4 offer instead.
const FORMATS = [
  ["video/mp4;codecs=avc1.42E01F", "mp4"],
  ["video/mp4;codecs=avc1", "mp4"],
  ["video/mp4", "mp4"],
  ["video/webm;codecs=vp9", "webm"],
  ["video/webm;codecs=vp8", "webm"],
  ["video/webm", "webm"],
];

export const VIDEO_UNSUPPORTED = "This browser cannot record video. Try Chrome, Edge or Safari, or export the PDF.";

// What this browser can record: { mimeType, extension }, or null when it
// cannot record a canvas at all.
export function videoSupport() {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") return null;
  if (typeof HTMLCanvasElement === "undefined" || !HTMLCanvasElement.prototype.captureStream) return null;
  for (const [mimeType, extension] of FORMATS) {
    if (window.MediaRecorder.isTypeSupported(mimeType)) return { mimeType, extension };
  }
  return null;
}

// Thrown when the person presses Cancel.
function cancelled() {
  const problem = new Error("Cancelled");
  problem.name = "AbortError";
  return problem;
}

// Records the video.
//   trip, cards, days  what the Export button was given
//   portrait           true for an upright video (phones), false for a wide one
//   onProgress({ stage, done, total, about })  told how far along it is;
//                      `about` is roughly how many seconds the video will be
//   signal             an AbortSignal; aborting it cancels the recording
// Returns { blob, filename, mimeType, seconds }.
export async function recordPlanVideo({ trip, cards, days, portrait = false, onProgress = () => {}, signal = null }) {
  const support = videoSupport();
  if (!support) throw new Error(VIDEO_UNSUPPORTED);

  const summary = planSummary(trip, cards, days);
  if (mapItems(summary).length === 0) throw new Error("No stop has a place on the map yet, so there is nothing to film.");
  // The tour: every stop in order. (A check-out is left out, the group has been there already.)
  const tour = summary.days.flatMap((day) => day.items.filter((item) => item.type !== "checkout").map((item) => ({ item, day })));

  const size = portrait ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
  const look = portrait
    ? { cardX: 32, cardWidth: 656, cardBottom: 56, title: 46, pitch: 36 }   // less tilt: a tall frame would show too much horizon
    : { cardX: 40, cardWidth: 600, cardBottom: 44, title: 44, pitch: 50 };

  const check = () => { if (signal?.aborted) throw cancelled(); };
  const sleep = async (ms) => { await new Promise((resolve) => setTimeout(resolve, ms)); check(); };

  onProgress({ stage: "Loading the map", done: 0, total: tour.length, about: tourSeconds(tour) });

  // The typefaces the page already uses, and the logo.
  const style = getComputedStyle(document.documentElement);
  const fonts = {
    display: `${style.getPropertyValue("--font-display").trim() || "Arial"}, Arial, sans-serif`,
    text: `${style.getPropertyValue("--font-text").trim() || "Arial"}, Arial, sans-serif`,
  };
  await Promise.all([document.fonts.load(`700 40px ${fonts.display}`), document.fonts.load(`600 20px ${fonts.text}`)]).catch(() => {});
  const logo = await new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = "/logo.png";
  });

  let made;
  try {
    made = await makeExportMap(summary, { ...size, pixelRatio: 1, dotRadius: 16 });
  } catch {
    check();
    throw new Error("The map could not be drawn in this browser, so the video cannot be made. The PDF still works.");
  }

  let frameTimer = 0;
  let recorder = null;
  try {
    check();
    const { map } = made;

    // The canvas that is filmed: the map with the caption drawn over it.
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");

    // What is on screen right now. The steps below change it; the loop paints it.
    const scene = { caption: tripCaption(summary), fraction: 0 };
    // Room to keep clear at the bottom of the map, where the caption sits.
    const cardRoom = look.cardBottom + 230;
    // The whole trip is framed clear of the caption: above it in an upright
    // video, to the right of it in a wide one.
    const wholeTrip = portrait
      ? { top: 130, bottom: cardRoom + 30, left: 56, right: 56 }
      : { top: 90, bottom: 70, left: look.cardX + look.cardWidth + 50, right: 70 };

    made.fitAll({ padding: wholeTrip });
    await made.whenSettled(9000);
    check();

    const paint = () => {
      drawFrame(ctx, size, look, fonts, logo, made.canvas, summary, scene);
      frameTimer = requestAnimationFrame(paint);
    };
    paint();

    // Start filming.
    const chunks = [];
    recorder = new window.MediaRecorder(canvas.captureStream(FRAMES_PER_SECOND), { mimeType: support.mimeType, videoBitsPerSecond: 2_500_000 });
    recorder.ondataavailable = (event) => { if (event.data && event.data.size > 0) chunks.push(event.data); };
    const finished = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = () => reject(new Error("The recording stopped unexpectedly. Try again."));
    });
    const startedAt = Date.now();
    recorder.start(1000);

    // The whole trip first.
    onProgress({ stage: "Recording", done: 0, total: tour.length });
    await sleep(PACE.introMs);

    // Then each stop in turn.
    for (let i = 0; i < tour.length; i++) {
      const { item, day } = tour[i];
      scene.caption = stopCaption(item, day);
      scene.fraction = (i + 0.5) / (tour.length + 1);
      onProgress({ stage: "Recording", done: i, total: tour.length, name: item.name });
      if (item.onMap) {
        made.showActive(item);
        map.flyTo({
          center: [item.lng, item.lat], zoom: 15, pitch: look.pitch, bearing: -20 + (i % 3) * 20,
          padding: { top: 60, bottom: cardRoom - 60, left: 0, right: 0 },
          duration: PACE.flyMs, essential: true,
        });
        await sleep(PACE.flyMs);
        // Give the map a moment to finish drawing the streets here.
        for (let waited = 0; waited < PACE.tilesMs && !map.areTilesLoaded(); waited += 100) await sleep(100);
        await sleep(PACE.holdMs);
      } else {
        await sleep(PACE.noPlaceMs);
      }
    }

    // Pull back to the whole trip to finish.
    made.showActive(null);
    scene.caption = tripCaption(summary);
    scene.fraction = 1;
    onProgress({ stage: "Finishing", done: tour.length, total: tour.length });
    made.fitAll({ padding: wholeTrip, duration: OUTRO_FLY_MS });
    await sleep(OUTRO_FLY_MS + PACE.outroMs);

    recorder.stop();
    await finished;
    check();
    const recordedMs = Date.now() - startedAt;
    const mimeType = support.mimeType.split(";")[0];
    let blob = new Blob(chunks, { type: mimeType });
    // A WebM recording does not say how long it is, so players could not show
    // its length or seek in it. Write the length in (lib/webm-length.js).
    if (support.extension === "webm") blob = await webmWithLength(blob, { frameMs: 1000 / FRAMES_PER_SECOND, fallbackMs: recordedMs });
    return {
      blob,
      filename: `${fileStem(trip.name)}-tour.${support.extension}`,
      mimeType,
      seconds: Math.round(recordedMs / 1000),
    };
  } finally {
    cancelAnimationFrame(frameTimer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    made.remove();
  }
}

// ---------- captions ----------

// The caption over the whole trip, at the start and the end.
function tripCaption(summary) {
  return {
    color: FOREST,
    eyebrow: summary.destination || "The plan",
    counter: "",
    title: summary.name,
    detail: `${summary.dates}. ${summary.headline}.`,
    tag: "",
  };
}

// The caption for one stop: the day, its number that day, its name and time.
function stopCaption(item, day) {
  let detail = item.until ? `${item.time} to ${item.until}` : item.time;
  if (item.label) detail = `${item.label}, ${detail}`;
  return {
    color: day.color,
    eyebrow: day.title,
    counter: `Stop ${item.number} of ${day.count}`,
    title: item.name,
    detail,
    tag: item.reserved ? (item.kind === "flight" ? "Fixed time" : "Reserved") : "",
  };
}

// ---------- drawing one frame ----------

// A box with rounded corners (older browsers get square ones).
function roundBox(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
  else ctx.rect(x, y, width, height);
}

// Breaks text into at most `max` lines that fit `width`; the last one ends
// in "..." if there was more.
function wrap(ctx, text, width, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const longer = line ? `${line} ${word}` : word;
    if (ctx.measureText(longer).width <= width || !line) { line = longer; continue; }
    lines.push(line);
    line = word;
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] += "...";
  }
  // Trim a line that is still too wide (one very long word).
  return lines.map((each) => {
    let fit = each;
    while (fit.length > 4 && ctx.measureText(fit).width > width) fit = `${fit.slice(0, -4)}...`;
    return fit;
  });
}

function drawFrame(ctx, size, look, fonts, logo, mapCanvas, summary, scene) {
  const { width, height } = size;
  const caption = scene.caption;
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";

  // The map fills the frame.
  ctx.drawImage(mapCanvas, 0, 0, width, height);

  // Top left: the logo and the trip's name on a Forest pill.
  ctx.font = `700 24px ${fonts.display}`;
  const brand = wrap(ctx, summary.name, width - 190, 1)[0];
  const pillWidth = ctx.measureText(brand).width + (logo ? 82 : 44);
  ctx.fillStyle = FOREST;
  roundBox(ctx, 32, 32, pillWidth, 52, 26);
  ctx.fill();
  if (logo) ctx.drawImage(logo, 44, 42, 32, 32);
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(brand, logo ? 88 : 54, 67);

  // The caption card.
  const pad = 28;
  const inner = look.cardWidth - pad * 2;
  ctx.font = `700 ${look.title}px ${fonts.display}`;
  const titleLines = wrap(ctx, caption.title, inner, 2);
  const lineHeight = look.title + 6;
  const cardHeight = pad + 24 + 20 + titleLines.length * lineHeight + 34 + pad - 8;
  const cardY = height - look.cardBottom - cardHeight;
  ctx.save();
  ctx.shadowColor = "rgba(26, 26, 26, 0.18)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#FFFFFF";
  roundBox(ctx, look.cardX, cardY, look.cardWidth, cardHeight, 28);
  ctx.fill();
  ctx.restore();

  // Its first line: a dot in the day's colour, the day, and "Stop 2 of 4".
  let y = cardY + pad + 18;
  ctx.fillStyle = caption.color;
  ctx.beginPath();
  ctx.arc(look.cardX + pad + 9, y - 7, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 20px ${fonts.text}`;
  ctx.fillStyle = INK_2;
  ctx.fillText(wrap(ctx, caption.eyebrow, inner - 190, 1)[0], look.cardX + pad + 28, y);
  if (caption.counter) {
    ctx.textAlign = "right";
    ctx.fillStyle = INK_3;
    ctx.fillText(caption.counter, look.cardX + look.cardWidth - pad, y);
    ctx.textAlign = "left";
  }

  // The stop's name.
  y += 20;
  ctx.font = `700 ${look.title}px ${fonts.display}`;
  ctx.fillStyle = INK;
  for (const line of titleLines) {
    y += lineHeight;
    ctx.fillText(line, look.cardX + pad, y - 6);
  }

  // Its time, and a "Reserved" tag when it is one.
  y += 30;
  ctx.font = `400 24px ${fonts.text}`;
  ctx.fillStyle = INK_2;
  const detail = wrap(ctx, caption.detail, inner - (caption.tag ? 150 : 0), 1)[0];
  ctx.fillText(detail, look.cardX + pad, y);
  if (caption.tag) {
    const tagX = look.cardX + pad + ctx.measureText(detail).width + 14;
    ctx.font = `600 18px ${fonts.text}`;
    const tagWidth = ctx.measureText(caption.tag).width + 24;
    ctx.fillStyle = MOON;
    roundBox(ctx, tagX, y - 23, tagWidth, 32, 16);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(caption.tag, tagX + 12, y - 1);
  }

  // The map's credit, small, bottom right.
  ctx.font = `400 13px ${fonts.text}`;
  ctx.textAlign = "right";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
  ctx.strokeText(MAP_CREDIT, width - 20, height - 20);
  ctx.fillStyle = INK_2;
  ctx.fillText(MAP_CREDIT, width - 20, height - 20);
  ctx.textAlign = "left";

  // A thin bar along the bottom shows how far through the trip the video is.
  ctx.fillStyle = "rgba(15, 61, 42, 0.18)";
  ctx.fillRect(0, height - 8, width, 8);
  ctx.fillStyle = FOREST;
  ctx.fillRect(0, height - 8, width * scene.fraction, 8);
}
