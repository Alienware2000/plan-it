// How a person shows up in the app: a round avatar with their initial.
// Each member of a trip gets their own colour, by their place in the member
// list, and keeps it everywhere. There are four colours; a fifth person
// starts again at the first.

// The first letter of a name. (An emoji counts as one letter; slice would cut it in half.)
export const firstLetter = (name) => ([...String(name || "")][0] || "").toUpperCase();

export function Avatar({ members = [], name, size = 28 }) {
  const place = Math.max(members.indexOf(name), 0) % 4;
  return (
    <span className={`avatar avatar-${place}`} style={{ width: size, height: size, fontSize: size * 0.44 }} title={name}>
      {firstLetter(name)}
    </span>
  );
}
