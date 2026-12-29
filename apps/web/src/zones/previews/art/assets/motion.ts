import { glow, image, linear, repeat, scatter } from './drawing';
type Sound = 'sea' | 'rain' | 'bell' | 'score' | 'feet' | 'vocal';

const sounds = {
  sea: ['#111330 #706390', '#ffce70', '#cac9ff'],
  rain: ['#0a2a39 #4a8198', '#51e3cf', '#d9f9ff'],
  bell: ['#113135 #847447', '#f6c16b', '#ffe8b1'],
  score: ['#381946 #965365', '#ffaba8', '#f6c679'],
  feet: ['#442338 #8e5f68', '#fb8884', '#ffdfa3'],
  vocal: ['#393465 #5883c7', '#b4e3ff', '#f8f8ff'],
} as const;
export function soundArt(motif: Sound, seed: number, chime: boolean) {
  const r = scatter(seed);
  const [base, stroke, accent] = sounds[motif];
  const count = chime ? 64 : 54 + r(13);
  const step = 440 / count;
  function amplitude(i: number, t: number) {
    if (chime) return [4, 7].includes(Math.floor(t * 8)) ? 0 : 0.92 * Math.exp(-2.5 * ((t * 8) % 1));
    switch (motif) {
      case 'bell':
        return t > 0.16 ? Math.exp(-4 * (t - 0.16)) : 0;
      case 'feet':
        return Math.pow(Math.cos(t * 13), 14) * 0.76;
      case 'vocal':
        return Math.pow(Math.sin(t * t * 21), 2) * 0.85;
      case 'score':
        return Math.pow(Math.sin(i * 0.23), 2) * 0.62 + 0.23;
      case 'rain':
        return 0.23 + r(36) / 100;
      case 'sea':
        return 0.45 + 0.33 * Math.sin(i * 0.44) + 0.2 * Math.sin(i * 0.19);
    }
  }
  const signal = repeat(count, (i) => {
    const t = i / count;
    const beat = amplitude(i, t);
    const h = Math.min(108, Math.round(6 + beat * (64 + r(65))));
    return `<path stroke="${t < 0.44 ? stroke : accent}" d="M${20 + Math.round(i * step)} ${132 - h}v${2 * h}"/>`;
  });
  return image(`<defs>${linear('back', base, 1, 0.62)}${glow('light', accent)}</defs>
    <path d="M0 0h480v270H0Z" fill="url(#back)"/>
    <circle cx="234" cy="132" r="104" fill="${accent}" opacity=".11"/>
    <circle cx="234" cy="132" r="151" fill="url(#light)" opacity=".13"/>
    <g stroke-width="4.5" stroke-linecap="round">${signal}</g>`);
}

const sheet = {
  moth: `<path d="M0 0C-13-19-39-26-42-17S-31-2-27 3Q-33 25-13 16Z" fill="url(#wing)"/>
    <path d="M-4 0-38-14-13 0-25 11Z" fill="#80af8c"/>
    <circle cx="-29" cy="-11" r="5" fill="#592c59"/><circle cx="-28" cy="-12" r="2.7" fill="#ffc657"/>
    <path stroke="#eaf8c2" stroke-width="1.2" fill="none" d="M0-4Q-4-19-12-14"/>`,
  fish: `<path d="M29 0C7-21-13-11-20 0-15 13 15 14 29 0Z" fill="url(#fin)"/>
    <path d="M-18 0-36-13-34 14ZM-10-7-2-18 6-9Z" fill="#f48a55"/>
    <circle cx="16" cy="-3" r="2" fill="#332837"/>`,
  bloom: `${repeat(7, (i) => `<ellipse transform="rotate(${51 * i})" cx="0" cy="-13" rx="7" ry="13" fill="url(#petal)"/>`)}<circle r="7" fill="#ffb142"/>`,
};

export function spriteArt(motif: keyof typeof sheet, seed: number, lantern: boolean) {
  const r = scatter(seed);
  const night = ['#26304b #584260', '#1a5b45 #379965', '#461a5e #7d3d6e', '#186884 #374273', '#263436 #005957'];
  const color = !lantern ? night[r(night.length)]! : '#203b40 #34465a';
  const cols = lantern ? 4 : 4 + r(2);
  const rows = lantern ? 2 : 3;
  const shades = ['#ff9658', '#e85e75', '#7dc5ed', '#ff8aba', '#9ccea3', '#b998ea'];
  const paint = shades[r(shades.length)]!;
  const stroke = lantern ? 0.36 : 0.18 + r(23) / 100;
  const arc = 11 + r(18);
  return image(`<defs>${linear('back', color, 1, 1)}${linear('wing', lantern ? '#b1faec #5de4d7 #277d9f' : '#ffe59d #cefcbe ' + paint)}
    ${linear('fin', paint + ' #fff0b5 ' + paint)}${linear('petal', '#fff1cb ' + paint)}
    <g id="frame">${sheet[motif]}</g></defs>
    <path d="M0 0h480v270H0Z" fill="url(#back)"/>
    ${repeat(cols * rows, (i) => {
      const frame = i / (cols * rows - 1);
      const scale =
        motif === 'moth'
          ? 0.68 + stroke * Math.cos(frame * Math.PI * 2)
          : motif === 'bloom'
            ? 0.76 - stroke + (0.46 + stroke) * frame
            : 0.75 + stroke;
      return `<g transform="translate(${Math.round(240 / cols + ((i % cols) * 480) / cols)} ${(lantern ? 70 : 47) + (lantern ? 130 : 88) * Math.floor(i / cols)}) scale(${lantern ? 1.22 : 1})">
        <rect x="-42" y="-36" width="84" height="72" rx="7" fill="#091828" opacity=".16"/>
        <use href="#frame" transform="rotate(${motif === 'fish' ? arc * Math.sin(frame * 6) : motif === 'bloom' ? arc * frame : 0}) scale(${scale} ${motif === 'moth' ? 1.24 : scale})"/>
        ${motif === 'moth' ? `<use href="#frame" transform="scale(${-scale} 1.24)"/><ellipse rx="3.2" ry="13" fill="#ffcb78"/>` : ''}
        </g>`;
    })}
    `);
}

export function fxArt(motif: 'ember' | 'snow' | 'rune' | 'storm' | 'aurora', seed: number) {
  const r = scatter(seed);
  const colors = {
    ember: ['#1e1632 #36192e', '#ff7724', '#ffe980'],
    snow: ['#6c8cb3 #22345e', '#86c1ed', '#ecfbff'],
    rune: ['#1a163e #222556', '#b381ff', '#ffddb6'],
    storm: ['#1f2843 #1a4454', '#5cc8ee', '#e0e8fd'],
    aurora: ['#381d5b #10193a', '#79ffbe', '#b79dff'],
  } as const;
  const [background, tint, light] = colors[motif];
  const sparks = motif === 'ember';
  const falling = motif === 'storm';
  const angle = r(32) - 16;
  const points = 5 + r(7);
  return image(`<defs>${linear('back', background)}${glow('tint', tint)}${glow('spark', light)}</defs>
    <path d="M0 0h480v270H0Z" fill="url(#back)"/>
    <circle cx="229" cy="126" r="185" fill="url(#tint)" opacity=".32"/>
    <g transform="rotate(${angle} 240 135)">${repeat(sparks ? 95 : 64, (i) => {
      const x = r(480),
        y = sparks ? Math.round(242 - 0.47 * x + 45 * Math.sin(0.017 * x) + r(97) - 48) : r(286);
      const radius = 1 + r(4);
      if (falling)
        return `<path stroke="#c4ebff" stroke-width="${radius / 2}" stroke-opacity=".5" d="M${x} ${y}l-10 57"/>`;
      if (sparks)
        return `<g transform="translate(${x} ${y})"><circle fill="url(#tint)" r="${4 * radius}"/><path fill="${i % 2 ? light : '#ffac35'}" d="M0 0l${-r(27)} 12 5-8Z"/></g>`;
      return `<circle cx="${x}" cy="${y}" r="${motif === 'snow' ? radius : radius / 2}" fill="${light}" opacity=".67"/>`;
    })}</g>
    ${
      motif === 'rune'
        ? `<g stroke="${light}" stroke-width="2.5" fill="none">
    <circle cx="240" cy="135" r="110"/><circle cx="240" cy="135" r="90"/><circle cx="240" cy="135" r="46"/>
    ${repeat(points, (i) => `<path d="M221 95l19-41 19 41M240 30v9" transform="rotate(${(360 / points) * i} 240 135)"/>`)}</g>
    <circle cx="240" cy="135" r="52" fill="url(#spark)"/>`
        : ''
    }
    ${motif === 'aurora' ? repeat(100, (i) => `<path fill="${i < 65 ? tint : light}" opacity=".16" d="M${i * 5} ${130 + 44 * Math.sin(i * 0.08)}l71-110-78 112Z"/>`) : ''}`);
}

export function gestureArt(motif: 'arc' | 'rig', seed: number) {
  const poses = motif === 'arc' ? 5 : 3;
  const r = scatter(seed);
  return image(`<defs>${linear('back', '#15354b #3b5d65')}</defs>
    <path fill="url(#back)" d="M0 0h480v270H0Z"/>
    <path d="M0 228h480" stroke="#60b0be" stroke-width="2"/>
    ${repeat(poses, (i) => {
      const y = poses === 3 ? 132 : Math.round(168 - 83 * Math.sin((i * Math.PI) / 4));
      const arm = r(70) - 35,
        knee = r(14);
      return `<g transform="translate(${Math.round(240 / poses + (i * 480) / poses)} ${y}) scale(${poses === 3 ? 1.45 : 0.9})" fill="#ffd678" stroke-linejoin="round">
        <path d="M-34 ${arm}l7-20L0-41 32-22 37 ${-arm}M0-41V0L-19 24 -24 56M0 0 28 ${14 + knee} 16 53" fill="none" stroke="#ceffed" stroke-width="6"/>
        <circle cy="-57" r="12"/><circle cy="-39" r="6"/><circle r="6"/><circle cx="28" cy="${14 + knee}" r="5"/><circle cx="-19" cy="24" r="5"/>
      </g>`;
    })}`);
}
