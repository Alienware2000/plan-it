// One Activity Card as it appears in the Activity Bank. The place's photo
// leads; under it the name, where it is, two facts, who sent it and the likes.

import { CATEGORY_LABELS, formatDuration } from "@/lib/cards";
import { linkSource } from "@/lib/links";
import { listNames } from "@/lib/people";
import { HeartIcon } from "./Icons";
import { Avatar } from "./People";
import Photo from "./Photo";

export default function ActivityCard({ card, members, me, onToggleLike, isNew }) {
  const likedByMe = card.likes.includes(me);
  const where = [
    CATEGORY_LABELS[card.category] || "Other",
    card.area,
    card.status === "scheduled" && "on the plan",
    !card.verified && "not checked yet",
  ].filter(Boolean).join(", ");
  const chips = [card.budget === "free" ? "Free" : card.budget, formatDuration(card.duration_min)].filter(Boolean);
  const likedBy = card.likes.length > 0 ? `Liked by ${listNames(card.likes)}` : "No likes yet";

  return (
    <article className={`card${isNew ? " card-new" : ""}`} id={`card-${card.id}`}>
      <Photo card={card} className="card-photo" />
      <div className="card-body">
        <h3 className="card-name">{card.name}</h3>
        <p className="card-area">{where}</p>
        {card.note && <p className="card-note">{card.note}</p>}
        {chips.length > 0 && (
          <ul className="card-chips">
            {chips.map((chip) => <li key={chip}>{chip}</li>)}
          </ul>
        )}

        <div className="card-foot">
          <span className="card-by">
            {card.suggested_by && <Avatar members={members} name={card.suggested_by} size={24} />}
            <span>
              from {card.suggested_by || "someone"}
              {card.source_link && (
                <>
                  {", "}
                  <a href={card.source_link} target="_blank" rel="noreferrer">{linkSource(card.source_link)}</a>
                </>
              )}
            </span>
          </span>
          <button
            className={`like${likedByMe ? " like-on" : ""}`}
            onClick={() => onToggleLike(card)}
            aria-pressed={likedByMe}
            aria-label={likedByMe ? `Remove your like from ${card.name}. ${likedBy}` : `Like ${card.name}. ${likedBy}`}
            title={likedBy}
          >
            {card.likes.length}
            <HeartIcon size={20} filled={likedByMe} />
          </button>
        </div>
      </div>
    </article>
  );
}
