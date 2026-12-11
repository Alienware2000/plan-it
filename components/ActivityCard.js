// One Activity Card as it appears in the Activity Bank.

import { CATEGORY_LABELS, formatDuration, usualHours } from "@/lib/cards";
import { linkSource } from "@/lib/links";
import { listNames } from "@/lib/people";
import { HeartIcon } from "./Icons";
import { Avatar, GroupRing } from "./People";
import Photo from "./Photo";

export default function ActivityCard({ card, members, me, onToggleLike, isNew }) {
  const likedByMe = card.likes.includes(me);
  const hours = usualHours(card.hours);
  const facts = [
    card.area,
    card.budget === "free" ? "Free" : card.budget,
    formatDuration(card.duration_min),
    hours,
  ].filter(Boolean);

  return (
    <article className={`card${isNew ? " card-new" : ""}`} id={`card-${card.id}`}>
      {card.image_url && <Photo card={card} className="card-photo" />}
      <div className="card-top">
        <div className="card-tags">
          <span className="tag">{CATEGORY_LABELS[card.category] || "Other"}</span>
          {card.status === "scheduled" && <span className="tag tag-on">Scheduled</span>}
          {!card.verified && <span className="tag tag-quiet" title="Not checked against Google Places yet">Unverified</span>}
        </div>
        <GroupRing members={members} likes={card.likes} />
      </div>

      <h3 className="card-name">{card.name}</h3>
      {card.note && <p className="card-note">{card.note}</p>}
      {facts.length > 0 && (
        <ul className="card-facts">
          {facts.map((fact) => <li key={fact}>{fact}</li>)}
        </ul>
      )}

      <p className="card-likes">
        {card.likes.length > 0 ? `Liked by ${listNames(card.likes)}` : "No likes yet"}
      </p>

      <div className="card-foot">
        <span className="card-by">
          {card.suggested_by && <Avatar members={members} name={card.suggested_by} size={22} />}
          <span>
            {card.suggested_by || "Someone"}
            {card.source_link && (
              <>
                {" from "}
                <a href={card.source_link} target="_blank" rel="noreferrer">{linkSource(card.source_link)}</a>
              </>
            )}
          </span>
        </span>
        <button
          className={`like${likedByMe ? " like-on" : ""}`}
          onClick={() => onToggleLike(card)}
          aria-pressed={likedByMe}
          aria-label={likedByMe ? `Remove your like from ${card.name}` : `Like ${card.name}`}
        >
          <HeartIcon size={16} filled={likedByMe} />
          {likedByMe ? "Liked" : "Like"}
        </button>
      </div>
    </article>
  );
}
