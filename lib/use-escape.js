// The Escape key closes a sheet, as on any dialog.
//   useEscape(onClose)          while the sheet is on the screen
//   useEscape(onClose, false)   not now (for example while it is working)

import { useEffect } from "react";

export function useEscape(onClose, active = true) {
  useEffect(() => {
    if (!active) return;
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, active]);
}
