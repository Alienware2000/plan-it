// Small helpers for showing the people on a trip.

// "Maya and Jordan", "Maya, Jordan and Sarah"
export function listNames(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
