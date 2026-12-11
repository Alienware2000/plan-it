// A card's photo, with a small link to where the photo comes from.

export default function Photo({ card, className = "" }) {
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
