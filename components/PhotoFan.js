// A small fan of place photos, like prints laid on a table. Used where a
// screen would otherwise be only words: the home page and the plan's start.

export default function PhotoFan({ cards }) {
  const withPhotos = cards.filter((card) => card.image_url).slice(0, 4);
  if (withPhotos.length < 3) return null;
  return (
    <div className="fan">
      {withPhotos.map((card) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={card.id} src={card.image_url} alt={card.name} loading="lazy" />
      ))}
    </div>
  );
}
