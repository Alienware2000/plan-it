// The trips opened on this device, newest first, so someone without an
// account can find their way back to a trip. Kept only in this browser
// (localStorage). Browser only.

const KEY = "plan-it:recent";
const MOST = 6;

export function recentTrips() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(list) ? list.filter((trip) => trip?.id && trip?.name) : [];
  } catch {
    return []; // private browsing, or nothing readable
  }
}

function save(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MOST))); } catch { /* nothing can be remembered here */ }
}

// Called when a trip opens. The demo trip has its own button, so it is left out.
export function rememberTrip({ id, name }) {
  try { if (id === "tokyo" || id === localStorage.getItem("plan-it:demo")) return; } catch { return; }
  save([{ id, name }, ...recentTrips().filter((trip) => trip.id !== id)]);
}

// Called when a trip turns out not to exist any more.
export function forgetTrip(id) {
  save(recentTrips().filter((trip) => trip.id !== id));
  try { if (localStorage.getItem("plan-it:demo") === id) localStorage.removeItem("plan-it:demo"); } catch { /* nothing remembered */ }
}
