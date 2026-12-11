// How people show up in the app: an avatar, and the "group ring".

import { memberColor } from "@/lib/people";

export function Avatar({ members, name, size = 28 }) {
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.44, background: memberColor(members, name) }}
      title={name}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

// A ring cut into one segment per trip member. A segment is filled with a
// member's colour once they like the card, so one glance shows how much of
// the group is in, and who. The number in the middle is the like count.
export function GroupRing({ members, likes, size = 44 }) {
  const stroke = size * 0.11;
  const radius = (size - stroke) / 2;
  const around = 2 * Math.PI * radius;
  const count = Math.max(members.length, 1);
  const gap = count > 1 ? Math.min(stroke * 1.4, around / count / 3) : 0;
  const segment = around / count - gap;

  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {members.map((name, i) => (
            <circle
              key={name}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              strokeWidth={stroke}
              strokeLinecap={count > 1 ? "round" : "butt"}
              stroke={likes.includes(name) ? memberColor(members, name) : "var(--line)"}
              strokeDasharray={`${segment} ${around - segment}`}
              strokeDashoffset={-(i * (segment + gap) + gap / 2)}
            />
          ))}
        </g>
      </svg>
      <span className="ring-count" style={{ fontSize: size * 0.36 }}>{likes.length}</span>
    </span>
  );
}
