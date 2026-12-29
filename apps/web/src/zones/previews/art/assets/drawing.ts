// Each file is a separate image document, so gradient and shape names are local to that image.
export function image(markup: string, viewBox = '0 0 480 270', height = 1080) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="1920" height="${height}">${markup}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}
export function linear(id: string, palette: string, x = 0, y = 1) {
  const colors = palette.split(' ');
  return `<linearGradient id="${id}" x2="${x}" y2="${y}">${colors.map((color, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="${color}"/>`).join('')}</linearGradient>`;
}

export function glow(id: string, color: string) {
  return `<radialGradient id="${id}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`;
}

export function repeat(count: number, draw: (i: number) => string) {
  return Array.from({ length: count }, (_, i) => draw(i)).join('');
}

export function scatter(seed: number) {
  let state = seed;
  return (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state * max) / 4294967296);
  };
}
