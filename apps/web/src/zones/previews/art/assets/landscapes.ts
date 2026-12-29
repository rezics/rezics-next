import { glow, image, linear, repeat, scatter } from './drawing';

function lighthouse(seed: number) {
  const r = scatter(seed);
  const cabin = (x: number, y: number, scale: number) =>
    `<use href="#cabin" transform="translate(${x} ${y}) scale(${scale})"/>`;
  const skies = ['#071d3b #305984 #e79a72', '#202448 #4f477f #faaf8d', '#053348 #39889a #c4eacb'];
  return `<defs>
    ${linear('sky', skies[seed % 3]!)}${linear('ocean', '#356785 #17405d #081c34')}
    ${linear('rock', '#745950 #2b3340 #0c2137', 0.25, 1)}
    ${linear('tower', '#ffd48e #f7ebd4 #b6cad0 #60778b', 1, 0)}
    ${linear('red', '#f69a52 #c54730 #9b3424 #413449', 1, 0)}
    ${glow('haze', '#ffb86b')}${glow('flare', '#ffe491')}
    <linearGradient id="beam"><stop stop-color="#ffedb1" stop-opacity="0"/><stop offset="1" stop-color="#fff6cc" stop-opacity=".88"/></linearGradient>
    <g id="cabin">
      <path d="M-25 0v-18l12-13 12 13V0" fill="#ffd794"/><path d="M-1 0v-18h28V0" fill="#574742"/>
      <path d="M-29-17l15-16h29l17 16H-2l-11-12-11 12" fill="#a64932"/>
      <path d="M-30-16l16-18h30" fill="none" stroke="#ffc585" stroke-width="1.8"/>
      <path d="M-17 0v-12h6V0M13-29v-9h5v11" fill="#3f3740"/>
      <path d="M3-13h6v8H3zm13 0h6v8h-6z" fill="#ffe79d"/>
    </g>
  </defs>
  <path fill="url(#sky)" d="M0 0H1200V282H0Z"/>
  <g fill="#f8e8c8" opacity=".72">${repeat(96, () => `<circle cx="${r(1200)}" cy="${r(175)}" r="${1 + r(3) * 0.34}"/>`)}</g>
  <circle cx="1042" cy="70" r="125" fill="url(#flare)" opacity=".33"/><circle cx="1042" cy="70" r="31" fill="#fff1be"/>
  <path fill="#f4ac8f" opacity=".33" d="M245 150l163-26 120 9 80 13-168-7zm660-34l118-16 132 8 45-6v10l-99 3-56-5z"/>
  <path fill="#486587" d="M0 190l84-9 92-50 76 44 53-15 101 34 80-36 83 38 40-5 94 19 137-52 64 11 88-30 29 15 97-44 82 12v165H0Z"/>
  <path fill="#213e5b" d="M0 227l156-55 110 49 44-32 91 31 74-16 57 15 59-10 70 13 35-5 66 15 252-41 94-33 92-5v135H0Z"/>
  <path fill="url(#ocean)" d="M0 242H1200V410H0Z"/>
  <g stroke="#679abb" opacity=".4">${repeat(99, () => `<path d="M${r(1180)} ${246 + r(164)}h${4 + r(73)}"/>`)}</g>
  <g stroke="#ffcd78" stroke-width="2" opacity=".74">${repeat(24, (i) => `<path d="M${730 + r(32) - i * 2} ${253 + i * 5}h${4 + r(i * 2 + 5)}"/>`)}</g>
  <path fill="#152c44" d="M549 245l43-6 56-1 57-11 41 3 56-34 57 4 48-16 32 4 56 35 71-20 40 12 94-31v135l-64-21-163 34-67-42-112-27-54-10-48-3z"/>
  <path fill="url(#rock)" d="M688 245l71-23 36-29 110-19 22 47-61 8-14 22-68 7Z"/>
  <path fill="#fcbe7a" opacity=".48" d="M721 239l44-18 40-32 54 4-46 7-34 18-6 14z"/>
  <path fill="#0b1d31" d="M799 245l53-22 42-19 102 12 34-19 44 13 126-59v188l-79 18-32-33-78 6-24-36-113-16z"/>
  ${cabin(633, 238, 0.55)}${cabin(679, 238, 0.65)}${cabin(784, 213, 0.8)}
  <g transform="translate(870 0)">
    <path d="M-27 187L-13 78h26l14 109Z" fill="url(#tower)"/>
    <path d="M-25 166l4-27h42l4 27Zm7-55l3-25h30l3 25Z" fill="url(#red)"/>
    <path fill="#273648" d="M-12 184v-11a5 5 0 0110 0v11zm4-54v-12h6v12zm6-27v-9h5v9zM-21 75h42l-5 7h-32z"/>
    <path d="M-17 54V37L0 23l17 14v17M0 29V15" fill="#763e34" stroke="#23394b" stroke-width="2"/>
    <path d="M-13 46h26v24h-26Z" fill="#ffae3a"/><path d="M-9 49h18v17h-18Z" fill="#fff0ae"/>
    <path d="M-17 45h34M-25 74h50M-25 74V63h50v11M-14 74V45M14 74V45" stroke="#273648" fill="none" stroke-width="3"/>
    <circle cy="57" r="62" fill="url(#haze)"/><circle cy="57" r="26" fill="url(#flare)"/><circle cy="57" r="8" fill="#fff9d8"/>
  </g>
  <path d="M336 77L867 51v14L336 238Z" fill="url(#beam)"/>
  <path d="M595 89q8-6 16 2 7-10 15-7m-53 28q7-4 13 2 5-6 11-5" fill="none" stroke="#102337" stroke-width="3"/>
  ${cabin(835, 193, 0.66)}${cabin(921, 193, 1)}${cabin(975, 206, 0.73)}
  <g transform="translate(${617 + r(65)} 311)">
    <path d="M-34 0l66-4-12 15h-39Z" fill="#0a1b2b"/><path d="M-2-59v59h-3v-59Z" fill="#1a2432"/>
    <path d="M-9-52L-36-9l27 3zm10 8v35l23-3z" fill="#f5d297"/>
    <path d="M-34 1h66m-62 15h41m-28 8h39" stroke="#b77e56" stroke-width="2"/>
  </g>
  <path fill="#0b1829" d="M863 362l337-91v139H643Z"/>
  ${cabin(1027, 331, 1.64)}${cabin(1128, 308, 2.23)}
  <path d="M799 380l401-86" stroke="#ffa956" stroke-width="4"/>
  <path d="M979 348v46m58-59v46m60-58v52m57-62v47" stroke="#1d3345" stroke-width="9"/>`;
}

function skyRail(seed: number) {
  const r = scatter(seed);
  const sky = ['#da7b84 #ffb979 #fff4b2', '#484076 #d56f6b #ffd597', '#6484a4 #c8e4e2 #ffdb97'];
  return `<defs>${linear('sky', sky[seed % 3]!)}${linear('ridge', '#955076 #472c55')}${glow('sun', '#fff09c')}
  <g id="trees"><path d="M0 0l11-26-6 1 10-21-5 1 10-27 10 27-5-1 10 21-6-1L40 0Z"/></g>
  <g id="car"><path fill="#602f47" d="M0 0h107v-21q0-8-8-8H8q-8 0-8 8Z"/><path fill="#b64033" d="M2-24h103v19H2z"/>
  <path stroke="#ffbc72" stroke-width="3" d="M0-5h107"/><path fill="#ffebac" d="${repeat(7, (i) => `M${6 + i * 14} -20h9v9h-9z`)}"/>
  <path stroke="#412744" stroke-width="7" stroke-dasharray="12 11" d="M4 0h101"/></g>
  </defs>
  <path fill="url(#sky)" d="M0 0h1200v410H0Z"/>
  <circle cx="850" cy="132" r="290" fill="url(#sun)"/><circle cx="850" cy="132" r="80" fill="#fff6c8"/>
  <path d="M0 106l275-11 128-9 85 6 148-1 86 14-295 2-143 8zm848 9l111-7 51-11 78 5 97-14 15 5v23l-141 1zM536 51l71-9 84 4 66 10z" fill="#fff2cb" opacity=".65"/>
  <path d="M0 122L89 77l109 59 132-32 67 55 84-70 70 48 87-29 68 26 31-26 97 65 65-22 103-50 57 58 96-65 45 31v285H0Z" fill="#ea9678"/>
  <path d="M0 163l240-69 116 79 81-41 79 36 93-57 37 38 44-19 65 59 50-15 121 31 73-61 74-12 69-53 58 28v303H0Z" fill="#bd696d"/>
  <path fill="url(#ridge)" d="M0 136l201 16 68 36 139-14 107 57 48-24 59 20 65-8 80 55 90-23 117-17 87-56 139-3v235H0Z"/>
  <path d="M0 280l132-4 48-25 72 9 83 34 117-13 66 21 133-18 85 32 80-18 55 14 117-40 169-52 43 8v182H0Z" fill="#653760"/>
  <path d="M632 353q78-13 127-14t27-9q-30-10 30-19l-9-2q-72 7-57 17t-72 5l-60 16-71 8-35 21z" fill="#df7d75"/>
  <path d="M412 174h788v20h-788Z" fill="#47213b"/>
  <g transform="translate(528 194)">${repeat(6, (i) => `<path fill="#4f2944" d="M${116 * i} 0h117v223h-14V69a45 51 0 0 0-90 0v154h-13z"/><path d="M${116 * i + 13} 112V69a45 51 0 0 1 90 0" fill="none" stroke="#af5252" stroke-width="5"/>`)}</g>
  <path stroke="#743950" stroke-width="7" d="M498 168H1200"/><path stroke="#ffb467" stroke-width="2" d="M498 181H1200"/>
  <g transform="translate(594 165)">
    <use href="#car"/><use href="#car" x="110"/><use href="#car" x="220"/>
    <path fill="#54253a" d="M330 0v-32h35v9h47v-21h12v21h9q9 3 9 15l12 8z"/>
    <path d="M335-28h23v13h-23zm35 9h60v5h-60zm67 3h5v6h-5z" fill="#ffe09b"/>
    <path stroke="#f0a760" stroke-width="3" d="M330-6h113"/>
  </g>
  <g fill="#fff5d8" opacity=".92">${repeat(19, (i) => `<ellipse cx="${1013 - i * 18}" cy="${108 - Math.sqrt(i) * 15 + r(13)}" rx="${9 + i * 2}" ry="${6 + i * 0.67}"/>`)}</g>
  <path d="M0 154l134-12 101 35 156-43 43 34 129 34 35 46 41 102 60 60H0ZM1200 118l-61 42-41 57-53 43-53 88-65 62h273Z" fill="#452448"/>
  <g fill="#331e3a">${repeat(28, () => {
    const x = r(144);
    return `<use href="#trees" transform="translate(${460 + x} ${167 + x * 0.81 + r(88)}) scale(${0.35 + r(85) / 100})"/>`;
  })}
   ${repeat(28, () => {
     const x = r(164);
     return `<use href="#trees" transform="translate(${1220 - x} ${130 + x * 1.22 + r(105)}) scale(${0.8 + r(120) / 100})"/>`;
   })}</g>
  <path fill="#291b34" d="M0 300l331-91 155 64 88 71 173 66H0Zm1200-56l-186 140-141 26h327z"/>`;
}

function glasshouse(seed: number) {
  const r = scatter(seed);
  const tree = (x: number, y: number, s: number) => `<use href="#palm" transform="translate(${x} ${y}) scale(${s})"/>`;
  const bed = (x: number, y: number, s: number) => `<use href="#pot" transform="translate(${x} ${y}) scale(${s})"/>`;
  return `<defs>
  ${linear('sky', '#9cd6cf #daecaf #fff4c6')}${linear('floor', '#f4d68e #e99469')}
  ${linear('leaf', '#0d655c #377941 #9abc49', 0.2, 0.8)}${glow('sun', '#fffcb1')}
  <path id="blade" d="M0 0Q-18-27 9-71Q37-16 0 0Z" fill="url(#leaf)"/>
  <g id="palm">
    <path d="M0 5Q-19-115 6-189" stroke="#654428" stroke-width="11" fill="none"/>
    <path d="M0 0Q-14-115 8-189" stroke="#9c763b" stroke-width="6" stroke-dasharray="2 5" fill="none"/>
    <path d="M-27 -14h54l-8 35h-37z" fill="#c76640"/><path d="M-27-14h24L1 21h-19z" fill="#e69459"/><path d="M-29-14h58v7h-58z" fill="#ffa771"/>
    <g transform="translate(6 -189)">${repeat(
      9,
      (
        i,
      ) => `<g transform="rotate(${i * 17 - 62}) scale(${(i % 2 === 0 ? -1 : 1) * (0.6 + r(53) / 100)} ${0.67 + r(50) / 100})">
      <path fill="${['#36874d', '#2c6544', '#719738', '#4c922f'][i % 4]}" d="M0 0Q42-25 72-4T112 63L93 33l4 16-17-29 3 14-20-24 4 14-19-19 4 12-23-13 4 6Z"/>
      <path stroke="#b2c549" stroke-width="2" fill="none" d="M0 0Q70-34 107 52"/>
    </g>`,
    )}</g>
  </g>
  <g id="pot">
    <g transform="translate(0 -35)">${repeat(9, (i) => `<use href="#blade" transform="rotate(${-86 + i * 19}) scale(${0.47 + r(68) / 100})"/>`)}</g>
    <path d="M-24-38h48l-7 38h-34z" fill="#b65336"/><path d="M-24-38h31L4 0h-21z" fill="#e68447"/>
    <path d="M-26-40h52v9h-52Z" fill="#f9aa60"/>
  </g></defs>
  <path d="M0 0h1200v410H0Z" fill="url(#sky)"/>
  <circle cx="824" cy="102" r="241" fill="url(#sun)"/><circle cx="824" cy="102" r="53" fill="#fffcd6"/>
  <g opacity=".4" fill="#fffbe0"><path d="M305 0l500 160-248-160zm763 0L843 190 1200 47V0Z"/></g>
  <path fill="#a3c874" d="M0 126l267-65 144 41 182 50 153-8 73 43 93-19 288-126v268H0z"/>
  <path fill="#72a869" d="M0 182l183-46 257 6 132 51 80-10 129 58 91-14 77-34 116-33 135 1v149H0Z"/>
  <g stroke="#4b8874" fill="none" stroke-width="4">
    ${repeat(12, (i) => `<path d="M${405 + i * 70} 270V0"/>`)}
    <path d="M0 91h1200M0 181h1200M0 219h1200"/>
  </g>
  <g fill="none" stroke="#2e7162"><path stroke-width="12" d="M535 316a277 284 0 0 1 554 0"/>
  <path stroke-width="6" d="M590 269a220 215 0 0 1 440 0M635 265a176 173 0 0 1 352 0"/>
  <path stroke-width="4" d="M810 0v90M607 0l112 117M1002 0 899 116M454 0l223 159M1155 0 946 153"/></g>
  <path d="M0 0h1200v27L1094 65 839 0H750L497 43 303 62 0 68z" fill="#154a43"/>
  <path fill="url(#floor)" d="M0 263H1200V410H0Z"/>
  <path fill="#fee99e" d="M793 263h33l53 147H587Z"/>
  <g stroke="#b57947" fill="none" opacity=".6"><path d="M0 312h1200M0 382h1200M0 280h1200M602 410l193-147 84 147M824 263l202 147M687 263 367 410"/></g>
  <g opacity=".74">${tree(1030, 276, 0.65)}${tree(574, 295, 0.82)}${tree(739, 274, 0.48)}${tree(899, 268, 0.42)}</g>
  <path d="M0 288h513l261-24H0ZM1200 245l-335 20 335 28Z" fill="#164f45"/>
  ${repeat(9, (i) => bed(437 + i * 37, 320 - 5 * i, 1.6 - 0.124 * i))}
  ${repeat(9, (i) => bed(875 + i * 41, 283 + i * 6, 0.6 + 0.12 * i))}
  ${tree(635, 337, 1)}${tree(1021, 348, 1.23)}${tree(486, 290, 1.25)}
  <g transform="translate(946 49)"><path d="M0-49v96l-23 38h46L0 47Z" fill="none" stroke="#784124" stroke-width="3"/><path d="M-25 83q25 48 50 0" fill="#b65832"/>
  ${repeat(7, (i) => `<use href="#blade" transform="translate(0 84) rotate(${i * 31 - 90}) scale(.55)"/>`)}</g>
  <path d="M819 91L471 410h78L858 83ZM745 116 400 390l81-16 282-283ZM896 110 735 410h31L911 119Z" fill="#fffaab" opacity=".18"/>
  <path d="M0 410V155l217-60 111 81 71 6 41 66 44-14 61 80 82 42 52 54Zm1200-235v235H932l83-51 110-37z" fill="#123d3e"/>
  ${repeat(19, (i) => `<use href="#blade" transform="translate(${i < 11 ? 370 + r(238) : 1016 + r(156)} 420) rotate(${r(119) - 59}) scale(${1 + r(165) / 100})"/>`)}
  <g fill="#f59357">${repeat(24, (i) => `<ellipse cx="${i < 12 ? 551 + r(58) : 1070 + r(66)}" cy="${330 + r(45)}" rx="3" ry="7"/>`)}</g>`;
}

type Landscape = 'harbor' | 'pass' | 'garden';
export function landscape(scene: Landscape, seed: number, wide = false) {
  const draw = { harbor: lighthouse, pass: skyRail, garden: glasshouse }[scene];
  const r = scatter(seed);
  const palette = ['#f1a53c', '#6c5ba3', '#76dda6', '#34406f', '#398197'];
  const style =
    wide || seed === 1911 ? '' : `<path fill="${palette[r(palette.length)]}" opacity=".18" d="M0 0h1200v410H0Z"/>`;
  const mirror = !wide && seed !== 1911 && r(2) === 1;
  const shade = wide
    ? `<linearGradient id="shade"><stop stop-color="#03142c" stop-opacity=".78"/><stop offset=".4" stop-color="#092238" stop-opacity=".42"/><stop offset=".7" stop-color="#0c1d2c" stop-opacity="0"/></linearGradient>
    <path d="M0 0h1200v410H0z" fill="url(#shade)"/>`
    : '';
  const x = seed === 1911 ? 454 : 360 + r(111);
  const sceneArt = mirror ? `<g transform="translate(${2 * x + 729} 0) scale(-1 1)">${draw(seed)}</g>` : draw(seed);
  return wide ? image(sceneArt + shade, '0 0 1200 410', 656) : image(sceneArt + style, x + ' 0 729 410');
}
