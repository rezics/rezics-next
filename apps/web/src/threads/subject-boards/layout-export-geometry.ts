/** CSS object-position and transform-origin use the same anchor on a Subject preview. */
export function imagePlacement(
  image: { width: number; height: number },
  frame: { width: number; height: number },
  fit: string,
  position: string,
  transform: string,
) {
  const [x, y] = position.split(' ').map((part) => (part.endsWith('%') ? Number.parseFloat(part) / 100 : 0.5));
  const zoom = Number(/^scale\(([\d.]+)\)$/.exec(transform)?.[1] ?? '1');
  const fitRatio = fit === 'cover' ? Math.max : Math.min;
  const scale = fitRatio(frame.width / image.width, frame.height / image.height) * zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (frame.width - width) * (x ?? 0.5), y: (frame.height - height) * (y ?? 0.5), width, height };
}

/** Split only between bands. Text, image and credit stay together, including on narrow clients. */
export function boardPages<T extends { height: number }>(bands: T[], available: number, gap = 0) {
  const pages: T[][] = [];
  let page: T[] = [];
  let room = available;
  for (const band of bands) {
    if (band.height > available) throw new RangeError('Board item is too tall to export');
    if (room < band.height) {
      pages.push(page);
      page = [];
      room = available;
    }
    page.push(band);
    room -= band.height + gap;
  }
  pages.push(page);
  return pages;
}
