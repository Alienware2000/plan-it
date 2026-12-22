// A card's photo, with a small link to where the photo comes from.
// A card with no photo gets a quiet block with the first letter of its name.

import { firstLetter } from "./People";

export default function Photo({ card, className = "" }) {
  if (!card.image_url) {
    return <div className={`photo card-photo-none ${className}`} aria-hidden="true">{firstLetter(card.name)}</div>;
  }
  return (
    <div className={`photo ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.image_url} alt={card.name} loading="lazy" draggable={false} />
      {card.image_page && (
        <a className="photo-credit" href={card.image_page} target="_blank" rel="noreferrer">Photo source</a>
      )}
    </div>
  );
}
