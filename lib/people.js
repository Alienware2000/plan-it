// Each member of a trip gets a colour, by their place in the member list.
// The colours are used for avatars, chat names and the like rings.

export const MEMBER_COLORS = ["#F2542D", "#2F6BFF", "#12A67C", "#8B4FE8", "#E0920A", "#E8488B", "#0E9BB5", "#7A8B00"];

export function memberColor(members, name) {
  const index = members.indexOf(name);
  return index === -1 ? "#9AA0A8" : MEMBER_COLORS[index % MEMBER_COLORS.length];
}

// "Maya and Jordan", "Maya, Jordan and Sarah"
export function listNames(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
