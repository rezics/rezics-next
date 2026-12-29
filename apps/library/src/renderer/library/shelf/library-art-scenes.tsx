import type { ArtScene } from './library-art';

function Stars() {
  return (
    <path
      fill="#fff"
      d="M28 25h2v2h-2zM70 61h2v2h-2zM132 30h1v1h-1zM153 54h2v2h-2zM201 15h2v2h-2zM218 68h1v1h-1zM14 124h2v2h-2zM68 156h2v2h-2zM43 100h1v1h-1zM98 84h1v1h-1zM10 45h1v1h-1zM91 14h1v1h-1zM53 41l1 5 5 1-5 1-1 5-1-5-5-1 5-1zM194 78l1 6 6 1-6 1-1 6-1-6-6-1 6-1zM41 161l1 6 5 1-5 1-1 6-1-6-5-1 5-1zM206 164h2v2h-2zM22 74h2v2h-2zM98 46h2v2h-2zM144 9h2v2h-2zM221 117h2v2h-2z"
    />
  );
}

export function NightFlight({ id, light, ink, mid, distant, compact, accent }: ArtScene) {
  if (compact)
    return (
      <g transform="rotate(-28 120 180)">
        <circle cx="120" cy="180" r="73" fill={light} />
        <path d="M8 177Q74 201 232 163Q165 215 8 192Z" fill={ink} />
        <path d="M2 183Q106 206 238 169Q116 226 2 194Z" fill={accent} />
      </g>
    );
  return (
    <>
      <Stars />
      <path fill={distant} opacity=".45" d="M0 179L240 38V78L0 196ZM0 168L121 105L0 176Z" />
      <g transform="rotate(-25 122 135)">
        <circle cx="122" cy="135" r="114" fill={`url(#${id}glow)`} />
        <ellipse cx="122" cy="135" rx="142" ry="18" fill="none" stroke={light} strokeWidth="8" />
        <circle cx="122" cy="135" r="66" fill={`url(#${id}glint)`} />
        <path fill={mid} d="M57 146C67 174 116 195 158 161S169 83 137 71A66 66 0 1 1 57 146" />
        <path
          fill={accent}
          d="M58 119Q117 125 167 112L138 121L188 118V132Q133 145 56 135ZM69 96Q103 98 139 91L110 98L168 95Q129 102 65 101ZM66 169Q127 170 179 158L177 165Q149 176 71 175Z"
          opacity=".55"
        />
        <path fill={ink} opacity=".5" d="M57 147Q118 158 186 142L184 156Q121 168 62 160Z" />
        <path fill={light} d="M-24 135C-24 163 268 163 268 135H260C253 152 -2 152 -16 135Z" />
        <path
          d="M-39 135C-39 170 283 170 283 135M-39 135Q-39 122 56 115M188 115Q248 116 272 126"
          fill="none"
          stroke="#fff"
          strokeWidth="1.3"
        />
      </g>
      <circle cx="46" cy="89" r="12" fill={light} />
      <circle cx="43" cy="86" r="11" fill={mid} />
      <path fill={distant} d="M0 205L29 197L55 217L68 211L111 235L194 203L212 209L240 191V360H0Z" />
      <path fill={mid} d="M0 211L39 227L63 224L110 249L155 244L180 231L192 233L240 205V360H0Z" />
      <path fill={ink} d="M0 239L45 245L74 261L93 258L111 267L152 263L182 247L223 242L240 232V360H0Z" />
      {/* A small interceptor banking in front of the planet. */}
      <g transform="translate(118 201) rotate(52)">
        <path fill={accent} d="M-15 7L-7 7L-17 196ZM12 10H19L14 225Z" />
        <path fill="#fff" d="M-13 10H-9L-13 113ZM13 10H16L14 130Z" />
        <path
          fill={ink}
          d="M0 -49L7 -12L15 -3L18 -14L20 0L36 20L9 14L7 18H-6L-8 14L-34 20L-19 0L-17 -13L-14 -4L-6 -11Z"
        />
        <path fill={light} d="M0 -49L-3 2L-8 -1L-31 16L-6 -11ZM4 -11L7 6L18 10Z" />
        <path fill={accent} d="M-4 15H5L0 48ZM-15 12H-8V16H-15ZM10 12H17V16H10Z" />
        <path fill="#fff" d="M-2 16H3L0 31Z" />
      </g>
    </>
  );
}

function Birds() {
  return (
    <path d="M37 130Q46 127 52 133Q54 125 65 123Q55 128 53 137Q46 131 37 130ZM28 149Q35 146 40 150Q44 145 51 146Q45 147 40 153Q35 149 28 149ZM73 106Q78 105 82 108Q84 104 90 103Q85 105 82 111Q79 107 73 106Z" />
  );
}

export function NorthCape({ id, light, ink, accent, mid, distant, compact }: ArtScene) {
  if (compact)
    return (
      <>
        <path fill={light} d="M110 120H143L168 255H79ZM0 88L115 132V144L0 166Z" />
        <path fill={accent} d="M83 125L125 97L167 125ZM101 168H151L157 203H92Z" />
        <path fill={ink} d="M0 266L104 235L240 251V360H0ZM94 143H159V154H94Z" />
      </>
    );
  return (
    <>
      <circle fill={`url(#${id}glow)`} cx="79" cy="165" r="115" />
      <circle fill={light} cx="79" cy="165" r="52" />
      <path
        fill={light}
        opacity=".45"
        d="M0 59Q23 51 44 59Q77 53 93 69L175 74H0ZM138 44Q176 37 191 30Q211 18 240 27V48ZM199 91Q224 76 240 76V88Z"
      />
      <path fill={distant} d="M0 165L31 175L43 193L73 201L97 212L173 203L240 174V236H0Z" />
      <path fill={mid} d="M0 191L19 196L32 213L70 217V224H0Z" />
      <g fill={ink}>
        <Birds />
      </g>
      <path fill={`url(#${id}shade)`} d="M0 219H240V360H0Z" />
      <path
        fill={light}
        d="M8 221H127L64 224L93 227L30 229L68 231L19 232L65 235L10 237L78 238L96 232L82 229L118 226L97 224L144 221Z"
      />
      <path fill={light} opacity=".4" d="M157 110L0 60V143L157 116Z" />
      <circle cx="158" cy="112" r="58" fill={`url(#${id}glow)`} />
      <path fill={ink} d="M142 196L148 123H145V120H148V104H144L157 93V85H159V93L172 104H168V120H172V124H169L178 195Z" />
      <path fill={light} d="M150 106H166V119H150ZM150 125H166L174 196H143Z" />
      <path fill={accent} d="M149 137H168L170 152H147ZM146 166H172L174 185H144ZM144 103L158 92L172 103Z" />
      <path fill={ink} opacity=".5" d="M159 125H168L176 194H160ZM157 106H159V119H157Z" />
      <path fill={ink} d="M175 171L190 161L207 171V194H175ZM151 181H156V193H151ZM153 155H156V161H153Z" />
      <path fill={light} d="M178 173H194V190H178ZM199 176H203V181H199Z" />
      <path fill={mid} d="M240 178L212 187L188 184L171 189L142 188L128 195L124 214L106 218L86 257L240 288Z" />
      <path fill={ink} d="M240 189L218 199L191 193L172 205L158 199L148 217L142 202L125 239L117 225L90 258L240 290Z" />
      <path
        fill={accent}
        d="M122 216L128 195L142 188L175 189L144 193L130 201ZM184 190L210 188L240 178V183L217 190ZM95 237L106 218L129 213L109 222Z"
      />
      <path
        fill={light}
        d="M0 231Q32 228 57 245Q95 267 150 228Q135 247 105 253Q161 246 183 229Q168 250 205 246L240 256V315H0Z"
      />
      <path fill={mid} d="M0 234Q40 236 53 248Q106 270 154 243Q140 263 195 250L240 256V360H0Z" />
      <path fill={ink} d="M0 248Q38 240 77 272Q43 258 22 264Q68 264 108 296Q187 288 240 244V360H0Z" />
      <path
        fill={light}
        d="M0 269Q69 264 106 307Q63 270 0 279ZM128 271Q203 273 240 219V235Q196 273 128 271ZM146 226h4v4h-4zM166 221h3v3h-3zM171 232h4v4h-4z"
      />
    </>
  );
}

function Pines({ id, ink, mid, distant }: ArtScene) {
  const tree = '#' + id + 'pine';
  return (
    <>
      <defs>
        <path
          id={id + 'pine'}
          d="M0 0L-2 -24L-17 -18L-8 -37L-14 -34L-6 -52L-11 -49L-4 -66L-8 -64L0 -99L7 -66L4 -69L11 -47L7 -50L15 -32L9 -35L18 -18L2 -24L2 0Z"
        />
        <g id={id + 'grove'}>
          <use href={tree} transform="translate(-30 8) scale(.57 .82)" />
          <use href={tree} transform="translate(-17 4) scale(.7 .58)" />
          <use href={tree} transform="scale(.7 1.2)" />
          <use href={tree} transform="translate(14 7) scale(.53 .74)" />
          <use href={tree} transform="translate(25 4) scale(.45 .52)" />
        </g>
      </defs>
      <path fill={distant} d="M0 187L89 229L170 215L240 165V360H0Z" />
      <g fill={mid}>
        <path d="M0 199L108 254L148 240L240 198V360H0Z" />
        <use href={'#' + id + 'grove'} transform="translate(49 241) scale(.55 .43)" />
        <use href={'#' + id + 'grove'} transform="translate(83 255) scale(.55 .34)" />
        <use href={'#' + id + 'grove'} transform="translate(175 243) scale(.6 .36)" />
        <use href={'#' + id + 'grove'} transform="translate(212 231) scale(.7 .52)" />
      </g>
      <g fill={ink}>
        <path d="M0 220L40 241L67 267L120 285L176 268L221 237L240 231V360H0Z" />
        <use href={'#' + id + 'grove'} transform="translate(19 256) scale(1 1.32)" />
        <use href={'#' + id + 'grove'} transform="translate(55 278) scale(.65 .8)" />
        <use href={'#' + id + 'grove'} transform="translate(225 265) scale(1.12 1)" />
      </g>
    </>
  );
}

export function Ridgeline(props: ArtScene) {
  const { id, accent, ink, mid, light, compact } = props;
  if (compact)
    return (
      <>
        <circle fill={light} cx="157" cy="150" r="55" />
        <path fill={mid} d="M0 223L86 128L240 274V360H0Z" />
        <path fill={light} d="M37 183L86 128L119 160L86 148L71 172L74 155Z" />
        <path fill={ink} d="M0 211L96 248L194 187L240 218V360H0Z" />
      </>
    );
  return (
    <>
      <circle fill={`url(#${id}glow)`} cx="142" cy="139" r="118" />
      <circle fill={light} cx="142" cy="139" r="69" />
      <path
        fill={light}
        opacity=".55"
        d="M0 41L117 69L52 61L91 75L0 56ZM240 83L128 105L199 96L174 103L240 98ZM0 90L99 111L0 99Z"
      />
      <path
        fill={props.distant}
        d="M0 169L41 154L62 133L89 150L125 109L138 125L146 122L181 158L221 114L240 127V263H0Z"
      />
      <path
        fill={light}
        d="M35 161L62 133L88 151L62 142L64 151L52 145ZM76 169L125 109L138 125L146 122L181 158L146 132L133 135L127 123L116 151L116 134L99 162L102 151ZM183 156L221 114L217 139L211 136Z"
      />
      <path fill={mid} opacity=".65" d="M0 152L35 166L76 186L130 154L119 171L171 150L182 158L200 153L240 117V221H0Z" />
      <path fill={`url(#${id}glow)`} d="M-50 108H281V320H-50Z" />
      <Pines {...props} />
      <g fill={ink}>
        <Birds />
        <path d="M39 262L100 238L164 236L156 253L144 257L132 274L139 304L51 296Z" />
        {/* Lone walker with a windswept scarf. */}
        <path d="M117 184Q117 170 126 170Q135 170 135 180L132 187L138 196L140 212L145 218L139 219L134 212L132 219L138 239L131 239L126 219L120 239H111L115 233L118 216L108 219L115 203L110 210L107 207L113 190Z" />
      </g>
      <path fill={accent} d="M118 184Q96 178 90 192Q84 204 61 191Q78 212 96 197Q102 187 116 191L131 191L135 185Z" />
      <path
        fill={light}
        d="M128 172Q137 173 133 184L131 178ZM133 192L138 199L139 210ZM87 244L116 238H163L136 241L133 246L125 242Z"
      />
    </>
  );
}

export function Starfall(props: ArtScene) {
  const { id, accent, light, compact } = props;
  return (
    <>
      {!compact && (
        <>
          <Stars />
          <path fill={accent} opacity=".62" d="M240 0Q85 84 118 171Q119 90 275 39Z" />
          <path
            fill={light}
            d="M271 0Q125 90 120 166Q114 77 271 -19ZM253 58Q140 122 130 160Q141 116 253 53ZM164 0L73 88L90 67ZM71 103L2 185L18 161Z"
          />
          <circle fill={`url(#${id}glow)`} cx="120" cy="170" r="107" />
          <Pines {...props} />
        </>
      )}
      <g transform={compact ? 'translate(120 180) scale(1.76)' : 'translate(120 165) rotate(12)'}>
        <path fill={light} d="M0 -55L16 -18L55 -15L25 11L33 48L0 29L-34 48L-25 10L-55 -15L-16 -18Z" />
        <path
          fill={accent}
          d="M0 0V-55L16 -18ZM0 0L55 -15L25 11ZM0 0L33 48L0 29ZM0 0L-34 48L-25 10ZM0 0L-55 -15L-16 -18Z"
        />
        <path fill="#fff" d="M0 -24L4 -4L22 0L4 4L0 24L-4 4L-22 0L-4 -4Z" />
      </g>
    </>
  );
}

export function LastTrain({ id, ink, accent, light, compact, mid, distant }: ArtScene) {
  if (compact)
    return (
      <>
        <circle fill={light} cx="90" cy="163" r="69" />
        <path
          fill={ink}
          d="M66 166Q57 84 132 102Q167 107 172 151Q176 185 240 181Q218 207 177 203L240 224L240 360H55Q52 236 107 222V194Q87 201 83 181L72 175L82 154Z"
        />
        <path fill={accent} d="M96 204L151 191Q172 215 233 214Q184 237 143 214L109 228Z" />
      </>
    );
  return (
    <>
      <Stars />
      <circle fill={`url(#${id}glow)`} cx="73" cy="177" r="130" />
      <circle fill={light} cx="73" cy="177" r="60" />
      <path
        fill="#fff"
        opacity=".48"
        d="M0 91Q14 84 31 90Q52 82 64 95L103 101L0 106ZM0 133L84 124L0 128ZM240 49Q218 44 202 58Q188 53 168 68L108 81L240 68ZM106 30L20 69L43 56Z"
      />
      <path
        fill={distant}
        d="M0 209H13V192H22V201H31V214H37V197H50V206H60V180H78V205H86V196H94V213H109V231H240V360H0Z"
      />
      <path fill={mid} d="M0 226H15V221H43V245H53V217H66V206H95V360H0Z" />
      <path
        fill={light}
        d="M65 187H76V190H65ZM65 194H76V197H65ZM19 227H25V233H19ZM32 227H38V233H32ZM57 221H62V235H57Z"
      />
      <g stroke={ink} fill="none">
        <path d="M24 111V272M7 124H44M12 135H40" strokeWidth="4" />
        <path
          d="M-5 132L13 118Q130 93 246 16M-5 133L35 118Q126 108 246 33M-4 142L38 130Q152 125 246 60M5 123L24 144L44 123"
          strokeWidth="1.6"
        />
        <path d="M-4 259L240 214M-4 284L240 239M34 251V320" strokeWidth="5" />
      </g>
      {/* Side profile lit by the station sunset. */}
      <path
        fill={ink}
        d="M112 143Q87 105 142 95Q188 88 194 146Q201 188 255 164Q235 186 208 181Q224 194 256 190V277L133 263L130 192Q98 204 92 177Q99 189 112 174Z"
      />
      <path
        fill={`url(#${id}glint)`}
        d="M108 118L158 145L150 185L164 212L123 225L126 192Q106 198 104 192L101 180L96 178L99 173L91 169L101 155L100 142Z"
      />
      <path fill={mid} d="M126 192Q142 184 149 162L146 200L125 211Z" />
      <path fill={ink} d="M105 146L124 143L112 141ZM101 149Q110 154 119 150Q109 158 101 149ZM98 175L108 176L100 177Z" />
      <path
        fill={ink}
        d="M76 158C99 127 85 113 115 98C140 79 183 96 193 134Q214 177 254 133Q239 167 208 161Q227 175 259 153Q229 194 181 162L163 216Q136 203 142 156Q139 185 107 204Q140 171 128 123Q120 139 95 146Q109 138 109 129Q97 150 76 158Z"
      />
      <path
        fill={mid}
        d="M100 121Q134 78 175 112Q152 100 129 112L146 102Q120 106 100 121ZM132 122Q157 124 169 153Q180 187 228 191Q181 196 161 160Q162 185 179 193Q155 186 152 153Q148 134 132 122ZM187 135Q219 177 241 147Q211 184 187 135Z"
      />
      <path
        fill="none"
        stroke={ink}
        strokeWidth="2"
        d="M68 176Q88 167 91 136Q100 72 163 100M149 115Q180 92 204 131Q222 149 247 121M125 127Q137 184 87 192M179 155Q212 211 257 176"
      />
      <path fill={ink} d="M80 360L83 268Q85 231 120 219L171 199Q194 213 207 242L231 360Z" />
      <path fill={mid} d="M88 303Q78 231 132 235Q96 248 88 303ZM145 242Q183 217 204 272Z" />
      <path
        fill={accent}
        d="M106 213L155 194Q166 188 179 208Q213 234 251 203L248 230Q225 249 180 228L108 237L100 224Z"
      />
      <path fill={light} d="M100 224L106 213L153 195L115 217L111 222L132 218L107 229Z" />
      <path
        fill="#fff0d4"
        d="M49 155Q58 147 65 150Q57 157 49 155ZM77 80Q76 66 91 68Q88 77 77 80ZM173 127Q186 113 190 117Q185 129 173 127ZM38 188Q31 173 25 177Q26 188 38 188ZM121 257Q132 245 143 249Q132 258 121 257ZM188 187Q200 177 209 181Q207 188 188 187ZM57 260Q65 242 75 247Q72 254 57 260Z"
      />
      <path
        fill={accent}
        d="M-3 68Q20 45 37 55Q21 74 -3 68ZM204 94Q211 74 232 77Q225 94 204 94ZM54 220Q54 212 64 207Q63 221 54 220ZM146 54Q137 52 133 44Q143 43 146 54ZM198 276Q208 253 238 251Q218 276 198 276Z"
      />
    </>
  );
}

export function CloudFleet({ id, light, accent, ink, mid, distant, compact }: ArtScene) {
  if (compact)
    return (
      <>
        <path fill={light} d="M103 220C-68 42 309 42 137 220Z" />
        <path fill={accent} d="M112 220Q45 124 120 87Q195 124 128 220Z" />
        <path fill={ink} d="M99 230H141L135 259H105Z" />
      </>
    );
  const balloon = '#' + id + 'balloon';
  return (
    <>
      <defs>
        <g id={id + 'balloon'}>
          <path fill={ink} d="M-13 34L-8 62H-6L-10 34ZM13 34L8 62H6L10 34ZM-10 59H10L8 72H-8Z" />
          <path fill={accent} d="M-8 61H1V70H-6Z" />
          <path fill={`url(#${id}glint)`} d="M-12 47C-19 24 -55 7 -49 -28C-41 -79 40 -79 49 -28C55 7 19 24 12 47Z" />
          <path
            fill={light}
            d="M-8 43C-20 8 -56 -40 -8 -65C-37 -44 -12 11 -5 43ZM8 43C20 8 56 -40 8 -65C37 -44 12 11 5 43ZM-1 45Q-9 -34 0 -66Q9 -34 1 45Z"
          />
          <path fill={ink} opacity=".28" d="M-23 29Q43 -6 19 -63Q56 -44 48 -9Q45 3 12 47H-12Z" />
          <path fill={ink} d="M-14 41H14L12 49H-12Z" />
          <path
            fill="none"
            stroke={ink}
            opacity=".65"
            strokeWidth="1.4"
            d="M-49 -27Q-45 -3 -35 -20Q-22 4 0 -18Q20 3 35 -20Q45 -3 49 -27"
          />
        </g>
      </defs>
      <circle cx="168" cy="161" r="116" fill={`url(#${id}glow)`} />
      <circle cx="168" cy="161" r="57" fill={light} />
      <path
        fill={light}
        opacity=".8"
        d="M0 50Q29 44 40 55Q59 48 76 63L168 68L0 73ZM240 35Q201 28 184 48L102 53H240ZM0 124L75 129H0ZM240 148L135 158L240 154Z"
      />
      <path fill={distant} d="M0 155L30 182L54 173L87 198L157 164L181 174L226 132L240 149V360H0Z" />
      <path fill={mid} d="M0 163L48 207L58 201L122 236L159 211L199 195L240 169V360H0Z" />
      <use href={balloon} transform="translate(189 166) scale(.42)" />
      <use href={balloon} transform="translate(144 193) scale(.19)" />
      <path fill={light} d="M0 206Q21 182 43 208Q67 204 80 223L136 228Q153 205 184 215Q212 190 240 200V300H0Z" />
      <path fill={`url(#${id}shade)`} d="M0 214Q47 203 73 231Q104 221 130 243Q162 221 191 223Q208 205 240 209V360H0Z" />
      <use href={balloon} transform="translate(92 143) rotate(-7)" />
      <path fill={ink} d="M0 228Q43 228 56 254Q75 249 108 274Q133 243 171 254Q196 217 240 239V360H0Z" />
    </>
  );
}
