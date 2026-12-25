import { useState } from 'react';
import type { PointerEvent } from 'react';

export function useChartHover(count: number) {
  const [index, setIndex] = useState<number | null>(null);

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !count) return;
    const ratio = Math.min(Math.max((event.clientX - bounds.left) / bounds.width, 0), 1);
    setIndex(Math.round(ratio * (count - 1)));
  }

  return {
    activeIndex: index !== null && index < count ? index : null,
    onPointerMove,
    onPointerLeave: () => setIndex(null),
  };
}
