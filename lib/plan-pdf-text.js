// Writing words into the PDF, in any alphabet. Browser only.
//
// The PDF's built-in typeface (Helvetica) only has Western European letters.
// A name in Korean, Japanese or Chinese, or one with an emoji in it, has no
// letters there and would print as nothing at all. So a line with letters
// like that is drawn by the browser instead, which can use every typeface the
// device has, onto a small canvas, and put in the PDF as a picture of the
// words: same size, weight and colour, in the same spot. Lines in Western
// letters stay real PDF text (sharp at any zoom, and they can be selected).

// Everything the built-in typeface can print.
const BUILT_IN = /^[\u0000-\u00FF]*$/;
// How the browser is asked for the same typeface.
const FAMILY = "Helvetica, Arial, sans-serif";
// Canvas pixels for each PDF point. 3 keeps the pictures sharp in print.
const SHARPNESS = 3;

// Tidies text for the page. When the built-in typeface can print it with only
// small swaps (straight quotes for curly ones, a plain "o" for a long "o" it
// does not have), those swaps are made. When it cannot (another alphabet, an
// emoji), the text is kept exactly as typed and drawn as a picture.
export function tidy(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  const simple = clean
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .replace(/[^\u0000-\u00FF]/g, (letter) => {
      const bare = letter.normalize("NFKD").replace(/[\u0300-\u036F]/g, "");
      return BUILT_IN.test(bare) ? bare : letter;
    });
  return BUILT_IN.test(simple) ? simple : clean;
}

// Splits text into letters as a reader sees them, so an emoji or an accented
// letter made of several parts is never cut in half.
function letters(text) {
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

// Makes the writer for one PDF document (`doc` is the jsPDF document).
// Returns { font, width, lines, shorten, text }:
//   font(size, style, color)   sets the type for what follows ("normal", "bold" or "italic")
//   width(words)               how wide one line is, in points
//   lines(words, wide)         the words broken into lines no wider than `wide`
//   shorten(words, wide)       one line; ends in "..." if it had to be cut
//   text(words, x, y, options) writes a line, or a list of lines, at x, y
export function pdfWriter(doc) {
  const now = { size: 10, style: "normal", color: "#000000" };
  const measurer = document.createElement("canvas").getContext("2d");
  const pictures = new Map(); // pictures already made, so a repeated line (the page foot) is stored once

  const browserFont = (size) => `${now.style === "italic" ? "italic " : ""}${now.style === "bold" ? 700 : 400} ${size}px ${FAMILY}`;

  function font(size, style = "normal", color = "#000000") {
    now.size = size; now.style = style; now.color = color;
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color);
  }

  function width(words) {
    if (BUILT_IN.test(words)) return doc.getTextWidth(words);
    measurer.font = browserFont(now.size); // one canvas pixel is one point here
    return measurer.measureText(words).width;
  }

  function lines(words, wide) {
    const clean = tidy(words);
    if (BUILT_IN.test(clean)) return doc.splitTextToSize(clean, wide);
    const out = [];
    let line = "";
    for (const word of clean.split(" ")) {
      const longer = line ? `${line} ${word}` : word;
      if (width(longer) <= wide) { line = longer; continue; }
      if (line) out.push(line);
      line = word;
      // A word wider than the line is broken between letters. (Japanese and
      // Chinese have no spaces, so a whole sentence is one "word".)
      while (width(line) > wide) {
        const parts = letters(line);
        let keep = parts.length - 1;
        while (keep > 1 && width(parts.slice(0, keep).join("")) > wide) keep--;
        out.push(parts.slice(0, keep).join(""));
        line = parts.slice(keep).join("");
      }
    }
    if (line) out.push(line);
    return out;
  }

  function shorten(words, wide) {
    const clean = tidy(words);
    if (width(clean) <= wide) return clean;
    const parts = letters(clean);
    while (parts.length > 1 && width(`${parts.join("").trimEnd()}...`) > wide) parts.pop();
    return `${parts.join("").trimEnd()}...`;
  }

  // One line as a picture: { id, data, wide, tall, rise } with sizes in points.
  // `rise` is how far the picture reaches above the line the letters sit on.
  function picture(line) {
    const key = [line, now.size, now.style, now.color].join("|");
    if (pictures.has(key)) return pictures.get(key);
    measurer.font = browserFont(now.size);
    const measured = measurer.measureText(line);
    const rise = Math.ceil(Math.max(measured.actualBoundingBoxAscent || 0, now.size)) + 1;
    const drop = Math.ceil(Math.max(measured.actualBoundingBoxDescent || 0, now.size * 0.3)) + 1;
    const wide = Math.ceil(measured.width) + 2;
    const canvas = document.createElement("canvas");
    canvas.width = wide * SHARPNESS;
    canvas.height = (rise + drop) * SHARPNESS;
    const ctx = canvas.getContext("2d");
    ctx.scale(SHARPNESS, SHARPNESS);
    ctx.font = browserFont(now.size);
    ctx.fillStyle = now.color;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(line, 1, rise);
    const made = { id: `words-${pictures.size + 1}`, data: canvas.toDataURL("image/png"), wide, tall: rise + drop, rise };
    pictures.set(key, made);
    return made;
  }

  // options: align ("left", "right" or "center"), lineHeightFactor (for a list
  // of lines), charSpace (extra space between letters, built-in typeface only).
  function text(words, x, y, options = {}) {
    const list = Array.isArray(words) ? words : [tidy(words)];
    const step = now.size * (options.lineHeightFactor || 1.15);
    list.forEach((line, i) => {
      const lineY = y + i * step;
      if (BUILT_IN.test(line)) {
        const how = {};
        if (options.align) how.align = options.align;
        if (options.charSpace) how.charSpace = options.charSpace;
        doc.text(line, x, lineY, how);
        return;
      }
      const made = picture(line);
      const left = options.align === "right" ? x - made.wide + 1 : options.align === "center" ? x - made.wide / 2 : x - 1;
      doc.addImage(made.data, "PNG", left, lineY - made.rise, made.wide, made.tall, made.id, "FAST");
    });
  }

  return { font, width, lines, shorten, text };
}
