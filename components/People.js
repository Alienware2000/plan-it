// How a person shows up in the app: a round avatar with their initial.

export function Avatar({ name, size = 28 }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.44 }} title={name}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
