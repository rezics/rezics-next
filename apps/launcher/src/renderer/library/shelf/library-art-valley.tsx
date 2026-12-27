import type { ArtScene } from './library-art';

export function FloatingValley({ id, ink, mid, distant, accent, light, compact }: ArtScene) {
  if (compact)
    return (
      <>
        <path fill={light} d="M31 98H94V161H31Z" />
        <path fill={ink} d="M0 197H70V220H138V168H240V360H0Z" />
        <path fill={accent} d="M0 184H70V219H0ZM115 164H240V205H115Z" />
        <path fill={mid} d="M161 126H187V180H161Z" />
        <path fill={light} d="M130 94H213V151H130Z" />
      </>
    );
  const tree = '#' + id + 'tree';
  const grass = `url(#${id}glint)`;
  const stone = `url(#${id}shade)`;
  return (
    <>
      <defs>
        <g id={id + 'tree'}>
          <path fill="#6c3834" d="M-6 -39H6V-2L0 0L-6 -2Z" />
          <path fill={ink} d="M0 0V-40H6V-2Z" />
          <path fill={mid} d="M-25 -49L3 -58L29 -49V-28L2 -19L-25 -28Z" />
          <path fill={accent} d="M-25 -49L2 -40V-19L-25 -28ZM-25 -49L3 -58L29 -49L2 -40Z" />
          <path fill={light} d="M-25 -49L3 -58L29 -49L2 -40Z" />
          <path
            fill={ink}
            opacity=".38"
            d="M-18 -47L4 -39L24 -47V-42L4 -35L-18 -43ZM2 -28L14 -32V-36L29 -41V-28L2 -19Z"
          />
          <path fill={mid} d="M-18 -66L4 -59L24 -66V-47L4 -40L-18 -47Z" />
          <path fill={grass} d="M-18 -66L4 -59V-40L-18 -47Z" />
          <path fill={light} d="M-18 -66L2 -73L24 -66L4 -59Z" />
          <path
            opacity=".45"
            fill={light}
            d="M-24 -40L-17 -38V-32L-24 -34ZM-6 -54L0 -52V-46L-6 -48ZM5 -56L12 -58V-54L5 -52Z"
          />
        </g>
      </defs>
      {/* Sun and cloud shelves */}
      <circle cx="72" cy="132" r="117" fill={`url(#${id}glow)`} />
      <path fill="#fffaba" d="M52 112H92V152H52Z" />
      <path
        fill="#fff"
        opacity=".78"
        d="M0 58H37V71H58V80H83V86H0ZM112 66H135V58H157V44H202V51H215V62H240V72H112ZM0 135H44V141H0ZM146 100H173V104H146ZM46 41H72V46H46Z"
      />
      <path
        fill={light}
        opacity=".6"
        d="M0 86H66V92H29V97H0ZM135 72H240V84H175V80H135ZM28 125H63V128H28ZM80 139H117V142H80Z"
      />
      <path
        fill={distant}
        opacity=".6"
        d="M0 173H15V157H28V167H41V180H52V174H67V165H78V158H96V178H114V156H132V145H177V166H240V245H0Z"
      />
      <path
        fill={stone}
        d="M0 132H16V145H28V156H37V173H45V190H62V203H88V192H98V184H120V207H194V174H224V131H240V250H0Z"
      />
      <path
        fill={light}
        opacity=".65"
        d="M0 132H16V145H28V156H37V173H45V190H62V203H48V194H31V180H26V160H18V149H6V137H0Z"
      />
      {/* A stream zigzags between terraces, disappearing into the haze. */}
      <path fill={grass} d="M0 185L95 211H153L240 183V360H0Z" />
      <path fill="#38b9ce" d="M78 211H116L92 218L177 229L124 248L240 275V360H0V290L138 278L54 249L130 231L67 219Z" />
      <path
        fill="#b5fff1"
        d="M78 211H96L74 219L137 231L65 249L104 262L54 249L130 231L67 219ZM98 215H109L92 218L137 224H122L83 218ZM89 244H124L116 246H81ZM126 237H154L142 240H119Z"
      />
      <path fill={mid} d="M0 196L53 210V218L0 207ZM240 210L168 227V233L240 220ZM0 218L87 235V241L62 247L0 243Z" />
      <path fill={grass} d="M0 213L87 235L58 239L0 226Z" />
      <use href={tree} transform="translate(43 207) scale(.36)" />
      <use href={tree} transform="translate(25 204) scale(.49)" />
      <use href={tree} transform="translate(58 231) scale(.28)" />
      <path fill={stone} d="M14 122L30 117L47 122V131L40 133V138L30 141L23 139V134L14 131Z" />
      <path fill={light} d="M14 122L30 117L47 122L30 127Z" />
      <use href={tree} transform="translate(28 122) scale(.31)" />
      {/* Suspended ledge and the waterfall spilling from its sunlit edge. */}
      <path
        fill={ink}
        d="M105 164L163 151L218 163V184L205 188V196L183 202V212L169 216V221L152 216V207L135 202V193L116 187V178L105 175Z"
      />
      <path fill={stone} d="M105 164L165 180V211L152 207V199L135 194V190L116 184V178L105 175Z" />
      <path fill={accent} d="M105 163H218V173L207 176V182L180 190V186L165 191L105 174Z" />
      <path fill={ink} opacity=".56" d="M165 181L218 163V173L207 176V182L180 190V186L165 191Z" />
      <path fill={grass} d="M105 163L159 146L218 163L165 181Z" />
      <path fill={light} d="M105 163L165 181V184L105 167ZM139 192L146 194V198L139 196Z" />
      <path fill="#46d7ef" d="M153 158L170 162L139 173V229H125V169L152 162L144 160Z" />
      <path
        fill="#fff"
        opacity=".75"
        d="M154 161L129 170V220H125V169ZM135 173L138 174V207H135ZM119 225H126V220H132V226H138V222H142V227H148V230H118Z"
      />
      <path fill={mid} d="M148 151L185 147L199 156V163L177 170L148 162Z" />
      <path fill={accent} d="M148 151L177 160V170L148 162Z" />
      <path fill={light} d="M148 151L170 144L199 152L177 160Z" />
      <use href={tree} transform="translate(172 153) scale(.98)" />
      <use href={tree} transform="translate(197 161) scale(.43)" />
      <use href={tree} transform="translate(127 162) scale(.32)" />
      {/* Dark foreground frames the brighter valley. */}
      <path fill={stone} d="M0 299L179 260L240 262V360H0Z" />
      <path fill="#b5fff1" d="M97 278L160 265L153 269L107 278ZM120 260H139L147 263H129ZM110 285H133L119 288H96Z" />
      <path fill={ink} d="M0 242L109 281V294L122 299V303L145 296V286L175 277V260L240 240V360H0Z" />
      <path
        fill={mid}
        d="M0 282L85 308V318L53 308V318L0 300ZM202 275L240 264V285L219 292V281L202 286ZM118 309L157 297V308L129 317V328L118 331Z"
      />
      <path fill={accent} d="M0 242L109 281V292L90 286V298L74 293V285L0 262ZM240 240L175 260V270L240 250Z" />
      <path fill={grass} d="M0 242L48 231L109 249V266L80 273ZM240 216L171 238L205 246L175 260L240 240Z" />
      <path fill={mid} d="M80 273L109 266V249L80 257Z" />
      <path fill={ink} d="M0 239L80 257V273L0 253Z" />
      <path fill={light} d="M0 239L80 257V263L0 245ZM175 260L240 240V245L175 265Z" />
      <path fill={accent} d="M1 245L80 263V272L55 266V270L36 266V261L1 253Z" />
      <use href={tree} transform="translate(230 233) scale(1.16)" />
      <use href={tree} transform="translate(9 245) scale(1.44)" />
      <path fill={light} d="M40 246V235H44V240H47V232H51V246ZM65 251V244H69V251ZM192 240V232H197V240Z" />
      <path fill="#ff7659" d="M43 231H55V237H43ZM63 239H72V246H63ZM188 227H199V235H188Z" />
    </>
  );
}
