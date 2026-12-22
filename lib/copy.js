// Copies text to the clipboard. Browser only.
// The browsers built into apps like Instagram and WhatsApp often refuse the
// modern way, so this tries the older one next, and as a last resort shows
// the text so it can be copied by hand. Returns true when it was copied.

export async function copyText(text, question = "Copy this link:") {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // not allowed here: try the older way below
  }
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.appendChild(box);
  box.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { /* not supported */ }
  box.remove();
  if (!copied) window.prompt(question, text);
  return copied;
}
