// How a person shows up in the app: a round avatar with their initial.
// Each member of a trip gets their own colour, by their place in the member
// list, and keeps it everywhere. There are four colours; a fifth person
// starts again at the first.

export function Avatar({ members = [], name, size = 28 }) {
  const place = Math.max(members.indexOf(name), 0) % 4;
  return (
    <span className={`avatar avatar-${place}`} style={{ width: size, height: size, fontSize: size * 0.44 }} title={name}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
