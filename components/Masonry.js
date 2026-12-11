"use client";

// Lays cards out in columns of uneven height. Cards are dealt left to right,
// so the first row keeps the order of the list and its tops line up.

import { Children, useEffect, useRef, useState } from "react";

export default function Masonry({ children }) {
  const box = useRef(null);
  const [count, setCount] = useState(2);

  // Two columns on a phone, three on a tablet, then as many as fit.
  useEffect(() => {
    const watcher = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width === 0) return; // hidden behind another tab
      setCount(width < 560 ? 2 : Math.max(3, Math.floor((width + 16) / 236)));
    });
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const columns = Array.from({ length: count }, () => []);
  Children.toArray(children).forEach((child, i) => columns[i % count].push(child));

  return (
    <div className="grid" ref={box}>
      {columns.map((column, i) => <div className="grid-col" key={i}>{column}</div>)}
    </div>
  );
}
