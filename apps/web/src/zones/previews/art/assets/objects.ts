import { glow, image, linear, repeat, scatter } from './drawing';

// Product studies on a shared studio floor. Accent, shadow and highlight pigments vary by edition.
const palettes = [
  ['#568887 #111e34', '#d06c36', '#692c30', '#ffe1aa'],
  ['#dbe9da #76b1b9', '#ce573a', '#804031', '#ffe0a3'],
  ['#d5ddff #7d91be', '#4163a7', '#24355e', '#ffdfa6'],
  ['#ffd99d #d9967c', '#496d76', '#203851', '#fff0bd'],
  ['#8ca9bd #2e3856', '#efb355', '#963c36', '#ffeba5'],
  ['#aadcc1 #599f83', '#315875', '#122f47', '#e3ecd5'],
  ['#efd0ab #dd8d94', '#d74e42', '#653356', '#fff2bf'],
  ['#f5f5df #b5b29d', '#1a7e6f', '#164753', '#f9ddae'],
  ['#8d708d #191f3e', '#bb5362', '#623655', '#ffce8c'],
  ['#d2d3c3 #8997a5', '#ea8c44', '#6d4835', '#f9ece2'],
] as const;

function lantern() {
  return `<ellipse cx="240" cy="245" rx="104" ry="14" fill="#020a17" opacity=".65"/>
  <circle cx="240" cy="144" r="164" fill="url(#corona)" opacity=".51"/>
  <path fill="none" stroke="url(#gold)" stroke-width="7" d="M181 139C145 20 206 10 240 10S335 20 299 139M220 55Q220 14 240 21 Q260 24 260 55"/>
  <path d="M203 90h74Q296 157 277 211h-74Q183 156 203 90Z" fill="url(#lamp)"/>
  <path d="M206 108Q189 155 205 201h11q-14-44-4-93Z" fill="#fff8ce" opacity=".7"/>
  <path d="M222 190c-17-27 18-36 17-66 12 25 31 48 16 66Z" fill="#fff8c5"/>
  <path d="M178 111h124M178 190h124M185 150q55 8 110 0" stroke="#76401b" stroke-width="4" fill="none"/>
  <path d="M185 106v100m110-100v100M215 108v93m50-93v93" stroke="url(#gold)" stroke-width="8"/>
  <path d="M185 114l110 79M295 114l-110 79" stroke="#4c2a20" stroke-width="5"/>
  <path d="M186 110l108 79M294 110l-108 79" stroke="#fed982" stroke-width="2"/>
  <g fill="url(#gold)" stroke="#6d371e" stroke-width="2">
    <path d="M175 109v-9l32-29V46h66v25l32 29v9Zm0 132 16-26v-15h98v15l16 26v5H175z"/>
    <path d="M198 44h84v9h-84zm-5 25h94v7h-94zm-17 27h128v8H176zm9 98h110v10H185zm-4 20h118v7H181zm-8 22h134v7H173Z"/>
  </g>
  <path stroke="#522418" stroke-width="6" stroke-dasharray="5 5" d="M217 61h46M193 230h94"/>
  <path fill="#fff7d5" d="M188 99h34v3h-34zm16-26h24v2h-24zm-12 124h42v3h-42zm-8 20h32v2h-32z"/>
  <g fill="#ffdf8a"><circle cx="185" cy="111" r="6"/><circle cx="295" cy="111" r="6"/></g>`;
}

function lens() {
  return `<ellipse cx="244" cy="238" rx="147" ry="17" fill="#061626" opacity=".72"/>
  <path fill="url(#gold)" d="M142 235l27-21v-63h142v63l27 21v9H142Z"/>
  <path d="M159 226h165" stroke="#5c311e" stroke-width="5"/>
  <ellipse cx="240" cy="128" rx="116" ry="112" fill="url(#gold)" stroke="#53342b" stroke-width="4"/>
  <circle cx="239" cy="127" r="102" fill="url(#glass)" stroke="#0b4553" stroke-width="4"/>
  <g fill="none">${repeat(12, (i) => `<circle cx="239" cy="127" r="${9 + i * 8}" stroke="#092139" stroke-width="4"/><circle cx="238" cy="126" r="${9 + i * 8}" stroke="#acf6db" stroke-width="2.8"/>`)}</g>
  <path d="M166 58l73 69-36-95 31-6 5 101 81 62 14-24-95-38z" fill="#fff4bc" opacity=".5"/>
  <circle cx="239" cy="127" r="62" fill="url(#corona)"/>
  <circle cx="239" cy="127" r="11" fill="#fff4ae"/>
  <g fill="#5d3820">${repeat(12, (i) => `<circle transform="rotate(${30 * i} 240 128)" cx="240" cy="20" r="3"/>`)}</g>`;
}

function cottage(shop: boolean) {
  return `<path d="M51 215l193 49 197-48-171-34Z" fill="#1e4549" opacity=".34"/>
  <path fill="#544032" d="M63 194l169-45 191 37v12l-164 54-196-48Z"/>
  <path d="M55 188l177-49 196 42-164 61Z" fill="#b88358"/>
  <g stroke="#80583c" stroke-width="2">${repeat(16, (i) => `<path d="M${65 + i * 12} ${191 + i * 3.1}l159-51"/>`)}</g>
  <path fill="#edc084" d="M102 189v-85l68-59 69 85v92Z"/>
  <path d="M239 222v-95l138-37v92Z" fill="#577682"/>
  <path d="M103 135l67-54 68 68v-22l-67-82-68 60Z" fill="#9d6d55" opacity=".5"/>
  <path d="M102 188v-80l67-58 70 80v92M377 92v90" stroke="#744333" stroke-width="7" fill="none"/>
  <path d="M139 199v-62l33 8v62Z" fill="#25556a"/><path d="M145 151l21 5v23l-21-5Z" fill="#fed488"/>
  <path d="M189 178v-35l27 7v35Z" fill="#34556b"/><path d="M152 113V92l24 5v22Z" fill="#fbe3a9"/>
  <path d="M88 113l81-79 148-24 84 92-162 47-70-97-74 72Z" fill="var(--shade)"/>
  <path d="M169 34l148-24 84 92-162 47Z" fill="var(--accent)"/>
  <path d="M171 42L95 120" stroke="var(--accent)" stroke-width="13"/>
  <path d="M184 51l150-22M197 70l152-25M211 90l154-30M226 111l155-35M237 131l156-40" stroke="#ffdf9f" stroke-width="4" opacity=".5"/>
  <path d="M191 32l69 112m5-124 75 100" stroke="var(--shade)" opacity=".5" stroke-width="3"/>
  <path d="M266 193v-34l26-8v35Zm56-16v-34l26-8v35Z" fill="#ffdc84"/>
  <path stroke="#975637" fill="none" stroke-width="4" d="M279 155v35m56-52v36"/>
  ${shop ? `<path d="M260 168 244 185l127-37-11-12v-11l-100 29z" fill="var(--accent)"/><path stroke="#fff1c5" stroke-width="16" stroke-dasharray="12 12" d="M253 166l111-32"/>` : ''}
  <path fill="none" stroke="#694f39" stroke-width="7" d="M82 183v17m44-6v17m41-7v16m43-6v17m47-8v19l145-46v-20m-77 50v-25"/>
  <path fill="none" stroke="#f7d39a" stroke-width="6" d="M81 182l176 41 147-47"/>`;
}

function sailboat() {
  return `<path stroke="#c9ffef" d="M59 227h351m-282 13h216m-248 10h99m44 3h122" opacity=".7" stroke-width="4"/>
  <path fill="#312f42" d="M67 182l100 8h130l121-22-58 57H137Z"/>
  <path d="M93 195q135 31 304-9l-11 13q-120 32-260 13Z" fill="var(--accent)"/>
  <path stroke="#74462e" stroke-width="8" d="M208 189V22M279 190V68"/>
  <path d="M201 39 87 184l121-10Q149 124 201 39Z" fill="#f5dcab"/>
  <path d="M222 35Q335 74 334 150L220 176Q238 81 222 35Z" fill="#fff0c3"/>
  <path d="M222 35Q337 82 334 150L220 176l109-36q-11-60-107-105z" fill="#db986c"/>
  <path d="M213 20 283 30l-70 10zm14 68 66-3q13 11 17 20l-84 7Z" fill="var(--accent)"/>
  <path stroke="#694634" stroke-width="3" fill="none" d="M208 36 71 184m149-10 132-26m-80-83 119 111m-182-8-132 16"/>
  <path stroke="#ffdfaf" stroke-width="6" stroke-dasharray="12 30" d="M150 201h166"/>`;
}

function train() {
  return `<path d="M30 223h385l57 22H78Z" opacity=".3" fill="#152333"/>
  <path stroke="#534756" stroke-width="6" d="M32 215h362m-326 25h400"/>
  ${repeat(
    2,
    (i) => `<g transform="translate(${45 + i * 181} 0)">
    <path d="M0 206V101q0-23 21-23h144l46 17v120H37Z" fill="var(--shade)"/>
    <path d="M0 108h161q12 0 12 15v87L0 199Z" fill="var(--accent)"/>
    <path d="M0 115h171v50H0Z" fill="#fdd686"/>
    ${repeat(5, (k) => `<path d="M${4 + k * 34} 121h28v36h-28Z" fill="#263647"/><path d="M${5 + k * 34} 122h24L${5 + k * 34} 146Z" fill="#50828d"/>`)}
    <path d="M12 82q-16 9-12 26h161l50-7q-9-23-28-23H17z" fill="#f8e1a3"/>
    <path d="M0 179l173 8" stroke="#fef5d8" stroke-width="5"/>
    <circle cx="32" cy="211" r="15" fill="#25283b"/><circle cx="139" cy="215" r="15" fill="#25283b"/>
  </g>`,
  )}
  <path d="M399 208V115q0-14 18-14t21 22v91Z" fill="#873937"/>
  <path d="M403 149v-31h28v31z" fill="#213d53"/><circle cx="417" cy="178" r="10" fill="#fff1a3"/>
  <path d="M204 81 174 59l30-23 31 23-31 22m-33-45h65" stroke="#60484b" stroke-width="6" fill="none"/>`;
}

function balloon() {
  return `<path d="M79 154l67-4 42 12H53Zm208-74 53-7 67 18h-86z" fill="#fff7df" opacity=".55"/>
  <path d="M221 221l-23-75 84 1-23 74M237 214l-5-57m15 57 2-55" stroke="#674337" fill="none" stroke-width="4"/>
  <path d="M240 17c-96 0-101 90-67 120l48 49h38l48-49c34-30 29-120-67-120Z" fill="var(--accent)"/>
  <path d="M240 17c-60 0-68 92-19 169h38c49-77 41-169-19-169Z" fill="#fff2c5"/>
  <path d="M240 17q-33 38-4 170h10q25-123-6-170Z" fill="var(--accent)"/>
  <path d="M164 120q68 36 152 0l-8 18q-64 28-136 0Z" fill="var(--shade)"/>
  <path d="M221 176h38v13h-38ZM216 212h48l-6 32h-36Z" fill="#764127"/>
  <path stroke="#eab271" stroke-width="5" d="M216 218h48m-45 13h42"/>`;
}

function instrument(kind: 'clock' | 'camera' | 'radio' | 'case') {
  if (kind === 'clock') {
    return `<path d="M187 71h106l-43-42V14h-20v15z" fill="var(--shade)"/>
      <circle cx="240" cy="139" r="107" fill="url(#gold)"/><circle cx="240" cy="139" r="97" fill="#fff0c5" stroke="var(--shade)" stroke-width="10"/>
      ${repeat(60, (i) => `<path transform="rotate(${6 * i} 240 139)" d="M240 52v${i % 5 === 0 ? 15 : 6}" stroke="#33354a" stroke-width="${i % 5 === 0 ? 5 : 2}"/>`)}
      <path fill="none" stroke="#193444" stroke-width="7" d="M199 98l41 41 54-37"/><path stroke="#d14434" stroke-width="3" d="M236 128l21 76"/><circle cx="240" cy="139" r="8" fill="#c17837"/>`;
  }
  const camera = kind === 'camera',
    radio = kind === 'radio';
  return `<g stroke="var(--shade)" stroke-width="10">
    <path d="M145 95V70q0-19 26-19h139q25 0 25 19v25" fill="none"/>
    <rect fill="var(--accent)" x="96" y="84" width="288" height="148" rx="20"/>
    <path d="M96 128h288" stroke-width="7"/>
  </g>
  <path d="M101 119v-11q0-19 17-19h236q19 0 21 12v18Z" fill="url(#gold)"/>
  ${
    camera
      ? `<path d="M173 100 205 60h77l30 40z" fill="var(--shade)"/>
    <circle fill="url(#gold)" cx="240" cy="157" r="77"/><circle fill="#2b2d3b" cx="240" cy="157" r="67"/>
    <circle fill="url(#glass)" cx="240" cy="157" r="55"/><circle fill="#0e1d32" cx="240" cy="157" r="27"/>
    <circle fill="#ebffeb" cx="223" cy="133" r="12"/>`
      : radio
        ? `<rect x="113" y="140" width="168" height="76" rx="6" fill="var(--shade)"/>
    <path stroke="#f6da9b" stroke-width="3" d="${repeat(7, (i) => `M122 ${149 + i * 10}H273`)}"/>
    <circle cx="332" cy="179" r="33" fill="url(#gold)"/><path d="M331 151v23" stroke="#74462e" stroke-width="5"/>`
        : `<path d="M144 86v142m193-142v142" stroke="var(--shade)" stroke-width="21"/>
    <path d="M127 116h34v32h-34zm193 0h34v32h-34zm-101 4h42v31h-42z" fill="url(#gold)"/>`
  }`;
}

function botanical(kind: 'pine' | 'plant' | 'pot', seed: number) {
  const r = scatter(seed);
  if (kind === 'pine')
    return repeat(
      3,
      (
        i,
      ) => `<g transform="translate(${[127, 338, 228][i]} 226) scale(${[0.62, 0.76, 0.98][i]})"><path d="M-11 7v-75h22V7Z" fill="#673f27"/>
    ${repeat(
      4,
      (
        j,
      ) => `<path transform="translate(0 ${-j * 43 - 23}) scale(${1 - j * 0.1})" d="M-85 0 0-97 85 0 12 12Z" fill="${['#174247', '#1d6450', '#39855d', '#6e9c57'][j]}"/>
      <path transform="translate(0 ${-j * 43 - 23}) scale(${1 - j * 0.1})" d="M0-97L85 0 8 12Z" fill="#063846" opacity=".53"/>`,
    )}</g>`,
    );
  if (kind === 'plant')
    return `<g transform="translate(240 178)">
    ${repeat(
      11,
      (i) => `<g transform="rotate(${i * 15 - 75}) scale(${0.69 + r(43) / 100})">
      <path stroke="#2d503e" stroke-width="4" d="M0 0v-73"/>
      <path fill="${['#2d6b39', '#6e9237', '#487b38', '#2f7258'][i % 4]}" d="M0-47q-42-1-38-43l22 6-20-16q4-13 15-19l13 19-6-28L0-145Q36-130 38-91L19-85l17 3Q32-41 0-47Z"/>
      <path d="M0-47v-98Q36-130 38-91L19-85l17 3Q32-41 0-47Z" fill="#082d35" opacity=".3"/><path d="M0-47v-89" stroke="#b0c975" stroke-width="2"/>
    </g>`,
    )}
    <path d="M-60-13H60L45 61h-90Z" fill="#b95137"/><path d="M-60-13H2L-4 61h-41Z" fill="#ed8a56"/>
    <path d="M-68-18H68V0H-68Z" fill="#e8703b"/><path d="M-66-16h113" stroke="#feb881" stroke-width="5"/>
    </g>`;
  return `<linearGradient id="pot"><stop stop-color="#234f56"/><stop offset=".23" stop-color="#8ddfcb"/><stop offset=".52" stop-color="#5da994"/><stop offset="1" stop-color="#12384c"/></linearGradient>
    <path d="M190 52v24c-73 27-44 119-12 157q62 13 124 0c40-54 45-137-12-157V52Z" fill="url(#pot)"/>
    <ellipse cx="240" cy="47" rx="67" ry="21" fill="#93cfbe"/><ellipse cx="240" cy="43" rx="55" ry="14" fill="#305760"/>
    <path d="M164 103q76 23 152 0m-162 72q86 28 172 0" stroke="#ead585" stroke-width="4" fill="none"/>
    <g fill="#e0f4e0">${repeat(5, (i) => `<path transform="translate(${173 + 33 * i} ${140 + 10 * Math.sin(i * 0.75)})" d="M0 17-8-2 0-14 8-2Z"/>`)}</g>`;
}

function stonework(kind: 'bridge' | 'tower') {
  if (kind === 'tower')
    return `<path d="M173 228l32-146h70l32 146Z" fill="#fff4d3"/>
    <path d="M190 151h100l-8-38h-84Zm-16 67h132l-10-38H184Z" fill="var(--accent)"/>
    <path d="M256 82h19l32 146h-49z" fill="#442855" opacity=".28"/>
    <path d="M191 87H289V46L240 15 191 45Z" fill="var(--shade)"/>
    <path d="M200 49h80v28h-80z" fill="#ffdf8e"/>
    <path d="M179 84h122M240 45v33m2 28v19m0 26v17" stroke="#553537" stroke-width="7"/>
    <path d="M225 229v-25a15 15 0 0130 0v25" fill="#4d3c41"/>
    <circle cx="240" cy="64" r="62" fill="url(#corona)"/>`;
  return `<path d="M38 96H442V219h-56v-48a50 46 0 0 0-100 0v48h-92v-48a50 46 0 0 0-100 0v48H38Z" fill="var(--shade)"/>
    <path d="M53 90H427V210h-49v-45a55 51 0 0 0-110 0v45h-55v-45a55 51 0 0 0-110 0v45H53Z" fill="var(--accent)"/>
    <path d="M39 85h402m-349 96v-16a66 62 0 0 1 132 0v16m33 0v-16a66 62 0 0 1 132 0v16" fill="none" stroke="#f6cd9c" stroke-width="12"/>
    <path d="M39 67h405" stroke-width="22" stroke="var(--shade)" stroke-dasharray="11 15"/>`;
}

const objects = {
  lantern,
  lens,
  house: () => cottage(false),
  shop: () => cottage(true),
  boat: sailboat,
  train,
  balloon,
  clock: () => instrument('clock'),
  radio: () => instrument('radio'),
  camera: () => instrument('camera'),
  case: () => instrument('case'),
  plant: (seed: number) => botanical('plant', seed),
  pot: (seed: number) => botanical('pot', seed),
  pine: (seed: number) => botanical('pine', seed),
  bridge: () => stonework('bridge'),
  tower: () => stonework('tower'),
};

export function objectArt(motif: keyof typeof objects, seed: number) {
  const [background, accent, shade, light] = palettes[seed % palettes.length]!;
  const r = scatter(seed);
  const mirror = seed > 1 && r(2) === 0 && motif !== 'clock';
  const scale = seed < 2 ? 0.95 : 0.82 + r(16) / 100;
  const decoration =
    seed < 2
      ? ''
      : [
          `<g fill="none" stroke="${light}" stroke-width="1" opacity=".28"><path d="${repeat(18, (i) => 'M' + (i * 50 - 200) + ' 270l370-270m-370 0 370 270')}"/></g>`,
          `<circle fill="${light}" cx="${185 + r(121)}" cy="134" r="110" opacity=".32"/>`,
          `<path d="M32 0h62L0 132V39Zm120 0h224L139 270H0v-86ZM430 0h50L250 270h-57Z" fill="${light}" opacity=".22"/>`,
          `<path d="M0 193L480 152V270H0Z" fill="${shade}" opacity=".18"/>`,
          '',
        ][r(5)]!;
  return image(`<defs>${linear('back', background, 0.63, 1)}
    ${linear('gold', '#744324 #eeb85b #fff0b1 #b87935 #70401e #af7636 #ffcc71', 1, 0)}
    ${linear('lamp', '#e07e26 #ffd263 #fff5b9 #ffc351 #d06626', 1, 0)}
    ${linear('glass', '#328087 #a6fbe8 #1b838b #16405a', 0.94, 0.4)}
    ${glow('corona', '#ffb143')}${glow('light', light)}
    </defs>
    <path fill="url(#back)" d="M0 0h480v270H0Z"/>
    <circle cx="${74 + r(295)}" cy="${12 + r(84)}" r="245" fill="url(#light)" opacity=".32"/>
    ${decoration}
    <g transform="translate(240 135) scale(${mirror ? -scale : scale} ${scale}) translate(-240 -135)">
    <ellipse cx="240" cy="236" rx="${motif === 'house' ? 0 : 128}" ry="11" fill="#102039" opacity=".22"/>
    <g style="--accent:${accent};--shade:${shade}">${objects[motif](seed)}</g></g>`);
}
