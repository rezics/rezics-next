/** Keep the copy in the selection. Only the decoded pixel lookup wraps at each join. */
export function movePixel(next: number, size: number, tile: boolean) {
  if (!tile) return Math.max(0, Math.min(size - 1, next));
  if (next >= 0 && next < size * 3) return next;
  // Beyond the outer edge, continue in the middle copy, even for a ten-pixel step on a tiny tile.
  return size + (((next % size) + size) % size);
}

/** Drawing, hit testing and the marker share the same rounded canvas edges. */
export function imageAxis(start: number, size: number, scale: number, density: number, copies: number) {
  const edge = (copy: number) => Math.round((start + copy * size * scale) * density);
  function pixel(position: number) {
    const at = position * density;
    for (let i = 0; i < copies; i++) {
      const from = edge(i);
      const to = edge(i + 1);
      if (from <= at && at < to) return i * size + Math.floor(((at - from) * size) / (to - from));
    }
    return undefined;
  }
  function centre(point: number) {
    const copy = Math.floor(point / size);
    const from = edge(copy);
    return (from + (((point % size) + 0.5) * (edge(copy + 1) - from)) / size) / density;
  }
  return { edge, pixel, centre };
}
