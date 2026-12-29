import { glow, image, linear, repeat, scatter } from './drawing';

const pigments = [
  ['#2b4865', '#387c95', '#f1dcac', '#cb6645'],
  ['#1b494c', '#3f877a', '#fff1c9', '#d9a744'],
  ['#394c71', '#6e93c6', '#f6f1db', '#df8360'],
  ['#70384b', '#b64d40', '#f9cd97', '#f59954'],
  ['#1c263f', '#424877', '#e1d7e3', '#8b92c3'],
] as const;

function ceramic(seed: number) {
  const [ink, body, clay, gold] = pigments[seed % pigments.length]!;
  const r = scatter(seed);
  const face =
    seed % 2 === 0
      ? `<path fill="${gold}" d="M0-37 7-11 30-26 13 0 30 26 7 11 0 37-7 11-30 26-13 0-30-26-7-11Z"/>`
      : repeat(4, (i) => `<path transform="rotate(${90 * i})" fill="${gold}" d="M0-35Q24-23 0-6Q-24-23 0-35"/>`);
  return `<defs><pattern id="tile" width="98" height="98" patternUnits="userSpaceOnUse" patternTransform="rotate(${(seed >>> 7) % 3 === 0 ? 32 : 0}) scale(${0.63 + r(56) / 100})">
    <rect x="2" y="2" width="94" height="94" rx="2" fill="${clay}"/>
    <g transform="translate(49 49)">
    ${repeat(
      4,
      (i) => `<path transform="rotate(${90 * i})" d="M-47-47h45l-13 11q-22-1-20 21L-47-2Z" fill="${ink}"/>
      <path transform="rotate(${90 * i})" fill="${body}" d="M5 7q2 22 25 22Q29 5 5 7"/>`,
    )}
    ${face}
    <circle fill="${ink}" r="${8 + r(7)}"/><circle fill="${clay}" r="4"/>
    </g></pattern></defs>
    <path fill="${ink}" d="M0 0h480v270H0Z"/><path d="M0 0h480v270H0Z" fill="url(#tile)"/>`;
}
function stone(seed: number) {
  const r = scatter(seed);
  const tones =
    seed % 2
      ? ['#69757e', '#6f8788', '#536675', '#8e9798', '#3b515e']
      : ['#a27f6b', '#92644f', '#a97559', '#cd8f6a', '#dea789'];
  return `<path d="M0 0h480v270H0Z" fill="#202e3c"/>
  ${repeat(6, (j) =>
    repeat(6, (i) => {
      const h = r(6);
      return `<g transform="translate(${i * 104 - (j % 2 ? 78 : 25)} ${j * 51 - 17})">
      <path fill="${tones[r(5)]}" d="M0 9L${4 + h} 0H93l8 6v35l-9 6H7l-7-5Z"/>
      <path d="M0 9L${4 + h} 0H93L14 5 4 ${18 + h} 3 40Z" fill="#ecf9ed" opacity=".55"/>
      <path d="M4 40l78-4 18-28v32l-9 6H7Z" fill="#0c1d25" opacity=".4"/>
      <path d="M12 12l${18 + h} -3h39l-17 ${h + 5} -29 -2z" fill="#fffcee" opacity=".15"/>
    </g>`;
    }),
  )}`;
}

function horizontal(seed: number, kind: 'wood' | 'water' | 'marble') {
  const r = scatter(seed);
  const wood = kind === 'wood',
    sea = kind === 'water';
  const colors = wood ? '#995029 #ebaf65 #874831' : sea ? '#74cfca #248e9a #235876' : '#e9ddc9 #c4bfb6 #e3d8ca';
  return `<defs>${linear('base', colors, 0.55, 1)}</defs><path d="M0 0h480v270H0Z" fill="url(#base)"/>
  <g transform="rotate(${wood ? -15 : sea ? 0 : 34} 240 135)" fill="none" stroke-linecap="round" stroke="${wood ? '#662c09' : sea ? '#a9fff2' : '#908072'}">
  ${repeat(74, (i) => {
    const y = i * 7 - 120;
    const t = (wood ? 9 : sea ? 24 : 84) + r(7);
    return `<path d="M-85 ${y}q55 ${-r(t)} 124 ${r(t)}t130 ${-r(t)}q56 ${r(t)} 147 0t197 ${r(t)}" stroke-width="${1 + r(4)}" opacity=".${1 + r(4)}"/>`;
  })}
  ${wood ? repeat(7, (i) => `<path d="M-120 ${72 * i - 79}h780" stroke-width="5"/><ellipse cx="${r(440)}" cy="${72 * i - 54}" rx="26" ry="6" stroke-width="3" opacity=".56"/>`) : ''}
  </g>`;
}

function plaid(seed: number) {
  const [ink, body, clay, gold] = pigments[seed % pigments.length]!;
  return `<defs><pattern id="tartan" width="108" height="108" patternUnits="userSpaceOnUse" patternTransform="rotate(${seed % 37}) scale(${0.75 + ((seed >>> 8) % 57) / 100})">
    <path fill="${body}" d="M0 0h108v108H0Z"/>
    <path stroke="${ink}" stroke-width="${26 + ((seed >>> 11) % 32)}" opacity=".73" d="M0 42h108M42 0v108"/>
    <path stroke="${clay}" stroke-width="10" opacity=".67" d="M0 88h108M88 0v108"/>
    <path stroke="${gold}" stroke-width="3" d="M0 36h108M36 0v108M0 48h108M48 0v108"/>
    <path stroke="#fff" opacity=".24" d="${repeat(54, (i) => `M${4 * i - 108} 0l108 108`)}"/></pattern></defs>
    <path d="M0 0h480v270H0Z" fill="url(#tartan)"/>`;
}

function sphere(seed: number, metal: boolean) {
  const [base, accent] = pigments[seed % pigments.length]!;
  const r = scatter(seed);
  const colors = metal
    ? '#272531 #fff4cb #ffe4aa #805933 #281e21 #c08341 #ffd69d'
    : '#fafaef #f4afb8 #8ac9f1 #214b75 #57b7ae #feebc9 #74cadd';
  return `<defs>
  ${linear('surface', colors, 0.01 + r(75) / 100, 1)}${glow('highlight', '#fff')}${linear('base', base + ' ' + accent, 1, 0.5)}
  <radialGradient id="depth" cx=".5" cy=".42"><stop offset=".36" stop-color="#071628" stop-opacity="0"/><stop offset=".94" stop-color="#071628" stop-opacity=".72"/><stop offset="1" stop-color="#fefcdb" stop-opacity=".55"/></radialGradient>
  </defs><path d="M0 0h480v270H0Z" fill="url(#base)"/>
  <ellipse fill="#081325" cx="254" cy="245" rx="143" ry="14" opacity=".45"/>
  <circle fill="url(#surface)" cx="240" cy="132" r="114"/>
  <circle fill="url(#depth)" cx="240" cy="132" r="114"/>
  <path d="M154 116Q168 55 221 46L203 80Q175 87 154 116ZM218 73l20-30 29 1-17 21Z" fill="white" opacity=".8"/>
  <circle cx="${161 + r(60)}" cy="${69 + r(40)}" r="47" fill="url(#highlight)" opacity=".72"/>
  <path d="M176 205q82 47 152-43-46 67-94 68Z" fill="#fffedc" opacity=".58"/>`;
}
export function materialArt(
  motif: 'tile' | 'wall' | 'marble' | 'wood' | 'fabric' | 'metal' | 'pearl' | 'water',
  seed: number,
) {
  const material =
    motif === 'tile'
      ? ceramic(seed)
      : motif === 'wall'
        ? stone(seed)
        : motif === 'fabric'
          ? plaid(seed)
          : motif === 'pearl' || motif === 'metal'
            ? sphere(seed, motif === 'metal')
            : horizontal(seed, motif);
  return image(`<defs>${glow('light', '#fff6e3')}${glow('shadow', '#031631')}</defs>${material}
    <circle cx="35" cy="32" r="310" fill="url(#light)" opacity=".25"/>
    <circle cx="449" cy="260" r="310" fill="url(#shadow)" opacity=".32"/>`);
}
