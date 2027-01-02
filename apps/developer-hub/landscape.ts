// Draw a fixed print at build time. Each ridge follows the same horizontal control points.
export function landscape() {
  const layers = [
    [226, 204, 206, 168, 190, 181, 143, 116, 87, 133, 153, 144, 172, 183, 205, 215],
    [240, 228, 218, 200, 202, 193, 187, 172, 164, 181, 165, 148, 127, 159, 195, 209],
    [254, 248, 230, 207, 181, 159, 146, 163, 194, 210, 219, 203, 187, 189, 211, 227],
    [275, 270, 262, 251, 239, 214, 197, 188, 196, 208, 229, 235, 230, 223, 239, 243],
  ];
  const ridges = layers.map((heights, layer) => {
    const lines = Array.from({ length: 19 }, (_, i) => {
      const t = i / 18;
      const y = heights.map((point, x) =>
        Math.round(point + t * (295 - point) + Math.sin(x * 1.3 + layer + t * 5) * (6 - t * 5)),
      );
      let curve = 'M0 ' + y[0];
      for (let x = 1; x < y.length; x++) {
        const start = y[x - 1]!;
        const end = y[x]!;
        const dy = Math.round((end - (y[x - 2] ?? start)) / 6);
        const next = Math.round(((y[x + 1] ?? end) - start) / 6);
        curve += 'c14 ' + dy + ' 28 ' + (end - start - next) + ' 42 ' + (end - start);
      }
      return '<path d="' + curve + (i ? '"/>' : 'V310H0Z" class="ridge"/>');
    });
    return '<g opacity="' + (0.55 + layer * 0.14) + '">' + lines.join('') + '</g>';
  });
  return `<svg class="landscape" viewBox="0 0 630 315" aria-hidden="true">
    <defs>
      <pattern id="grid" width="54" height="54" patternUnits="userSpaceOnUse">
        <path d="M54 0H0V54" opacity=".1"/>
        <path d="M0 4V0H4 M50 0H54V4 M0 50V54H4 M50 54H54V50" opacity=".5"/>
      </pattern>
    </defs>
    <rect width="630" height="300" fill="url(#grid)" stroke="none"/>
    <circle cx="393" cy="116" r="68" fill="#df3d35" stroke="none"/>
    ${ridges.join('')}
  </svg>`;
}
