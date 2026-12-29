import { image, linear, repeat, scatter } from './drawing';

const inks = [
  ['#112f4b', '#256885', '#8fc6a4', '#ffe4ae', '#fa7441'],
  ['#331e4c', '#79456c', '#da6862', '#fff6bc', '#eda544'],
  ['#102f38', '#176161', '#50ad87', '#f1e5b1', '#f9ae5c'],
  ['#472733', '#824050', '#d67255', '#ffeed5', '#ffbe6b'],
  ['#282743', '#535396', '#de8d9e', '#fdce9d', '#fffadc'],
] as const;
type Graphic = 'city' | 'mountain' | 'print' | 'island' | 'panel' | 'icons' | 'type' | 'sign';

function art(motif: Graphic, seed: number) {
  const [ink, mid, tint, paper, spot] = inks[seed % inks.length]!;
  const r = scatter(seed);
  const sun = `<circle cx="${225 + r(126)}" cy="96" r="69" fill="${spot}"/>`;
  const layer = (y: number) => `M0 ${y + 45}${repeat(9, (i) => `L${64 * i} ${y + r(114)}`)}V270H0Z`;
  const star = `<path fill="${spot}" d="M0-26 6-6 26 0 6 6 0 26-6 6-26 0-6-6Z"/>`;
  switch (motif) {
    case 'mountain':
    case 'print':
      return `<path d="M0 0h480v270H0Z" fill="${paper}"/>${sun}
      <path d="${layer(44)}" fill="${tint}"/><path d="${layer(93)}" fill="${mid}"/>
      <path d="${layer(153)}" fill="${ink}"/>
      <path d="M98 48q8-6 13 2 6-8 12-5m4 24q8-6 13 2 6-8 12-5" stroke="${ink}" stroke-width="3" fill="none"/>
      ${motif === 'print' ? `<path d="M18 18h444v234H18Z" stroke="${paper}" stroke-width="26" fill="none"/><path d="M22 22h436v226H22Z" stroke="${ink}" stroke-width="2.5" fill="none"/>` : ''}`;
    case 'city':
      return `<defs>${linear('sky', ink + ' ' + mid + ' ' + tint)}</defs>
        <path d="M0 0h480v270H0Z" fill="url(#sky)"/>${sun}
        ${repeat(13, (i) => {
          const x = i * 40 - 14,
            y = 28 + r(88);
          return `<path d="M${x} 270V${y}h43v242Z" fill="${i % 2 ? ink : mid}"/>
          <path d="M${x} ${y}h43" stroke="${spot}" stroke-width="3"/>
          <path d="${repeat(27, (j) => (r(4) ? `M${x + 6 + (j % 3) * 11} ${y + 14 + Math.floor(j / 3) * 16}h6` : ''))}" stroke="${i % 2 ? spot : paper}" stroke-width="8"/>`;
        })}<path fill="${ink}" d="M0 124l70 11 30-11 28 32v68l91-51 86-14 56 23 57-54 62-19v161H0Z"/>
        <path d="M0 219q153-25 232 6t248-28M0 243q153-25 232-1t248-18" stroke="${spot}" fill="none" stroke-width="4"/>`;
    case 'island':
      return `<defs><pattern id="grid" width="45" height="45" patternUnits="userSpaceOnUse">
        <path d="M0 45V0h45" fill="none" stroke="${paper}"/></pattern></defs>
        <path d="M0 0h480v270H0Z" fill="${mid}"/><path d="M0 0h480v270H0Z" fill="url(#grid)" opacity=".44"/>
        ${repeat(
          6,
          (i) => `<g transform="translate(${37 + i * 84} ${35 + r(170)}) rotate(${r(240)})">
          <path fill="${tint}" stroke="${paper}" stroke-width="4" d="M20-35 41-15 31 13 19 9 4 32-5 30-24 57-46 26-35 9-32-16-8-36Z"/>
          <path fill="${ink}" d="M-18 3l-8 15 25-4 17-14 6-18-28-4Z"/></g>`,
        )}
        <path d="M66 229Q152 26 226 128T421 69" stroke="${paper}" fill="none" stroke-dasharray="8 6" stroke-width="3"/>
        <g transform="translate(404 69)"><circle r="32" stroke="${paper}" fill="${ink}" stroke-width="3"/>${star}</g>`;
    case 'panel':
    case 'icons': {
      const corners = motif === 'icons' ? 16 + r(30) : 4 + r(19);
      const symbols = [
        star,
        `<circle r="23" stroke="${paper}" stroke-width="5" fill="none"/>`,
        `<path d="M0-31 21 0 0 31-21 0Z" fill="${spot}"/>`,
        `<path d="M21 0a21 21 0 1 0-20 23L0 0Z" fill="${paper}"/>`,
        `<path d="M0 32Q-19 6-19-5a19 19 0 0 1 38 0Q19 6 0 32Z" fill="${spot}"/><circle cy="-4" r="7" fill="${mid}"/>`,
        `<path d="M0-31 17 24 0 11-17 24Z" fill="${paper}"/>`,
        `<path d="M-27 6 0-25 27 6M-21 4v21h42V4" fill="none" stroke="${spot}" stroke-width="6"/>`,
        `<path d="M-23-16V16M0-28v56M23-16V16" stroke="${paper}" stroke-linecap="round" stroke-width="10"/>`,
      ];
      for (let i = symbols.length - 1; i > 0; i--) {
        const j = r(i + 1);
        [symbols[i], symbols[j]] = [symbols[j]!, symbols[i]!];
      }
      return `<rect width="480" height="270" fill="${ink}"/>
        ${repeat(
          8,
          (i) => `<g transform="translate(${71 + 113 * (i % 4)} ${69 + Math.floor(i / 4) * 128})">
          <rect x="-45" y="-45" width="90" height="90" fill="${mid}" stroke="${tint}" stroke-width="3" rx="${corners}"/>
          ${symbols[i]}</g>`,
        )}
        ${
          motif === 'panel'
            ? `<rect width="300" height="113" x="90" y="76" rx="15" fill="${ink}" stroke="${paper}" stroke-width="3"/>
         <g transform="translate(140 132)">${star}</g>
         <path d="M185 116h163m-163 26h111" stroke="${spot}" stroke-linecap="round" stroke-width="10"/><path d="M185 161h87" stroke="${tint}" stroke-linecap="round" stroke-width="4"/>`
            : ''
        }`;
    }
    case 'type':
    case 'sign':
      return `<path d="M0 0h480v270H0Z" fill="${ink}"/>
        <path d="M25 69H455M25 171H455M25 126H455" stroke="${mid}" stroke-width="2"/>
        <path d="M40 22H441M40 249H441" stroke="${spot}" stroke-width="4"/>
        <g font-family="${motif === 'type' ? 'serif' : 'sans-serif'}" text-anchor="middle">
        <text x="240" y="171" font-size="${127 + r(24)}" font-style="${r(3) === 1 ? 'italic' : 'normal'}" font-weight="${r(2) ? 400 : 700}" fill="${paper}">${['Aa', 'Gg', 'Qq', 'Bb', 'Ww', 'Oo', 'Yy', 'Tt', 'Jj', 'Pp', 'Ff', 'Kk', 'Dd', 'Mm', 'Rr', 'Vv'][r(16)]}</text>
        <text x="240" y="234" fill="${spot}" font-size="26" letter-spacing="${8 + r(7)}">0123456789</text></g>`;
  }
}

export function graphicArt(motif: Graphic, seed: number) {
  return image(art(motif, seed));
}
