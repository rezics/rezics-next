import { catalogueExamples } from './catalogue-showcase';

const {
  id,
  fact,
  item,
  snak,
  date,
  routes: catalogue,
} = catalogueExamples('0193f141', 'Ridge Index', 'https://ridge.example/folio');
export const folio = item(
  1,
  'schema:MusicAlbum',
  'Folio of tides',
  [date('2017-03-04')],
  'Check the 2017 release and the double disc reissue against the printed lists.',
);
const duration = (seconds: number) =>
  fact('schema:duration', { amount: '+' + seconds, unit: 'http://www.wikidata.org/entity/Q11574' });
const lens = item(2, 'schema:MusicRecording', 'Salt lens', [duration(202)]);
const kiln = item(3, 'schema:MusicRecording', 'The glass kiln', [duration(224)]);
const alternate = item(4, 'schema:MusicRecording', 'The glass kiln', [duration(281)]);
const jetty = item(5, 'schema:MusicRecording', 'Jetty at noon');
const mist = item(6, 'schema:MusicRecording', 'Mist parcel');
const sketch = item(7, 'schema:MusicComposition', 'Sketch for a fen');
const extra = item(8, 'schema:MusicRecording', 'Last ferry east');
const hidden = item(9, 'schema:MusicRecording', 'Behind the fold');
const studies = Array.from({ length: 15 }, (_, index) =>
  item(100 + index, 'schema:MusicRecording', 'Jetty study ' + (index + 1)),
);
function edition(index: number, number: string, tracks: (typeof lens)[]) {
  return item(index, 'schema:MusicRelease', 'Folio of tides', [
    fact('schema:releaseOf', folio.id),
    fact('schema:catalogNumber', number),
    date(index === 10 ? '2017-03-04' : '2025-07-29'),
    ...tracks.map((target, i) => {
      if (target === hidden) {
        const row = fact('schema:track', target.id);
        row.references = [];
        return row;
      }
      const slot = target === lens && index === 11 ? (i === 1 ? 20 : 21) : undefined;
      const row = fact('schema:track', target.id, [
        snak('schema:position', String(i + 1)),
        ...(slot ? [snak('wdt:P642', id(slot))] : []),
        ...(target === jetty && index === 11 ? [snak('wdt:P1932', 'Noon at the jetty')] : []),
      ]);
      row.references = [
        {
          hash: 'fold-' + index + '-' + i,
          parts: [
            snak('schema:name', { language: 'en', text: number + ' · folded insert' }),
            snak('schema:pagination', slot === 21 ? 'Disc 2 · track 11' : 'Entry ' + (i + 1)),
          ],
        },
      ];
      return row;
    }),
  ]);
}
let interrupted = false;
let shortWindows = false;
let lateReads = 0;
export function prepareEvidenceRetry() {
  interrupted = false;
  // The reissue continuation and the track check succeed. The first source inspection fails.
  lateReads = 3;
  return () => {
    lateReads = 0;
  };
}
export function prepareShortWindows() {
  interrupted = false;
  shortWindows = true;
  return () => {
    shortWindows = false;
  };
}
export function prepareTrackOrder() {
  interrupted = true;
}
const contents = [
  folio,
  lens,
  kiln,
  alternate,
  jetty,
  mist,
  sketch,
  extra,
  hidden,
  ...studies,
  item(20, 'skos:Concept', 'Disc 1 · 02'),
  item(21, 'skos:Concept', 'Disc 2 · 11'),
  edition(10, 'RI-07', [lens, jetty, kiln, mist, sketch, ...studies]),
  edition(11, 'RI-07-D', [jetty, lens, alternate, extra, sketch, ...studies, lens, hidden]),
  edition(12, 'RI-07-P', []),
];
const original = contents.find((entry) => entry.id === id(10))!;
const earlier = Array.from({ length: 19 }, (_, i) => edition(200 + i, 'RI-' + (30 + i), []));
const membership = original.statements['schema:releaseOf']!;
const repeated = fact('schema:releaseOf', folio.id);
let changed = false;
let paged = false;

export function prepareEditionPages(mode: 'compare' | 'changed' | 'repeated') {
  interrupted = false;
  paged = true;
  changed = mode === 'changed';
  if (mode === 'repeated') membership.push(repeated);
  return () => {
    changed = false;
    original.revision = 1;
    if (mode === 'repeated') membership.pop();
    paged = false;
  };
}

export const routes = [
  ...catalogue({
    items: [...earlier, ...contents],
    active: () => paged,
    cover: () => null,
    listing(subject, query) {
      if (changed && subject === folio && query.get('property') === 'schema:releaseOf' && query.has('cursor'))
        original.revision = 2;
      return undefined;
    },
  }),
  ...catalogue({
    items: contents,
    cover: () => null,
    listing(subject, query) {
      if (shortWindows && query.get('property') === 'schema:track' && subject.id === id(11)) return { limit: 5 };
      if (subject.id !== id(11) || query.get('property') !== 'schema:track' || !query.has('cursor')) return;
      const failEvidence = lateReads === 1;
      if (lateReads > 0) lateReads -= 1;
      if (interrupted || failEvidence) {
        interrupted = false;
        return { status: 503 };
      }
    },
  }),
];
