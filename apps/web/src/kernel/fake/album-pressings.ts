import { COPY_CONDITION_VALUES, type CopyConditionPatch } from '@rezics/client';
import { catalogueExamples } from './catalogue-showcase';
import { storyAccountId } from './identities';
import accounts from '../recorded/accounts.json';

const {
  id,
  fact,
  item,
  snak,
  date,
  routes: catalogue,
} = catalogueExamples('0193ef96', 'Silt Records', 'https://silt.example/catalogue/delta');
export const delta = item(
  1,
  'schema:MusicAlbum',
  'Delta',
  [date('2024-07-26')],
  'Three runs of the same double album. Check the number on the spine and the last track on the second disc.',
);
const opening = item(2, 'schema:MusicRecording', 'Blue channel');
const alternative = item(3, 'schema:MusicRecording', 'Blue channel');
const pieces = Array.from({ length: 19 }, (_, i) => item(100 + i, 'schema:MusicRecording', 'Survey ' + (i + 1)));
const track = (target: typeof opening, position: number, slot?: number) => {
  const entry = fact('schema:track', target.id, [
    snak('schema:position', String(position)),
    ...(slot ? [snak('wdt:P642', id(slot))] : []),
  ]);
  if (slot)
    entry.references = [
      {
        hash: 'sleeve-' + slot,
        parts: [
          snak('schema:name', { language: 'en', text: 'Delta · printed sleeve' }),
          snak('schema:pagination', slot === 7 ? 'Disc 1 · track 1' : 'Disc 2 · track 11'),
        ],
      },
    ];
  return entry;
};
const editions = ['SL-41', 'SL-41-R', 'SL-41-X'].map((number, i) =>
  item(10 + i, 'schema:MusicRelease', 'Delta', [
    fact('schema:releaseOf', delta.id),
    fact('schema:catalogNumber', number),
    date(i === 0 ? '2024-07-26' : '2025-01-17'),
    fact('wdt:P437', id(4)),
    fact('schema:recordLabel', id(5)),
    track(i === 2 ? alternative : opening, 1, 7),
    ...pieces.map((piece, index) => track(piece, index + 2)),
    ...(i === 1 ? [track(opening, 21, 8)] : []),
  ]),
);
export const pressingId = editions[0]!.id;
type Holding = CopyConditionPatch & { id: string; subjectId: string; kind: string; status: string; revision: number };
const inventory = new Map<string, Holding>();
const choices = COPY_CONDITION_VALUES.map((id) => ({
  id,
  label: id[0]!.toUpperCase() + id.slice(1).replaceAll('_', ' ').replace(' plus', '+'),
  description: 'Personal observation',
}));
function holdingRow({ mediaCondition, packagingCondition, ...row }: Holding, detail = false) {
  if (!detail) return row;
  const observed = (id: Holding['mediaCondition']) => {
    if (id === undefined) return { state: 'not_recorded' };
    if (id === null) return { state: 'cleared' };
    return { state: 'recorded', id, label: choices.find((choice) => choice.id === id)!.label };
  };
  const physical = row.kind === 'physical';
  const statuses = (physical ? ['owned', 'disposed'] : ['owned']).map((id) => ({
    id,
    label: id === 'owned' ? 'Owned' : 'Disposed',
    labelLanguage: 'en',
  }));
  return {
    ...row,
    presentation: {
      meaning: 'known',
      kindLabel: physical ? 'Physical' : 'Digital',
      kindLabelLanguage: 'en',
      statusLabel: statuses.find((entry) => entry.id === row.status)?.label,
      statusLabelLanguage: 'en',
      statusEditing: { state: 'supported', statuses },
      mediaCondition: observed(mediaCondition),
      packagingCondition: observed(packagingCondition),
      conditionEditing: physical
        ? { state: 'supported', currentness: 'current', choices }
        : { state: 'unavailable', currentness: 'current', reason: 'unsupported' },
    },
  };
}
let interrupted = false;
function summary(edition: typeof delta) {
  return { id: edition.id, type: edition.type, types: [edition.type], label: edition.labels.en, cover: null };
}
export function preparePressings(pair = false) {
  interrupted = true;
  inventory.clear();
  const copy = {
    id: id(31),
    revision: 1,
    subjectId: pressingId,
    subject: summary(editions[0]!),
    status: 'owned',
    kind: 'physical',
    location: 'Cabinet 3',
    note: 'SL-41 · crease near the spine.',
    source: null,
    acquiredOn: null,
    disposedOn: null,
    mediaCondition: 'near_mint',
    packagingCondition: 'fair',
  } as const;
  inventory.set(copy.id, copy);
  if (pair) {
    const second = {
      ...copy,
      id: id(32),
      location: 'Cabinet 4',
      note: 'SL-41 · scratch across side B.',
      mediaCondition: 'fair',
      packagingCondition: 'near_mint',
    } as const;
    inventory.set(second.id, second);
  }
  return () => inventory.clear();
}
export const routes = catalogue({
  items: [
    delta,
    opening,
    alternative,
    ...pieces,
    ...editions,
    item(4, 'skos:Concept', 'Compact disc'),
    item(5, 'schema:Organization', 'Silt Records'),
    item(7, 'skos:Concept', 'Disc 1 · 01'),
    item(8, 'skos:Concept', 'Disc 2 · 11'),
  ],
  cover: () => null,
  listing(subject, query) {
    if (interrupted && subject.id === id(11) && query.has('cursor') && query.get('property') === 'schema:track') {
      interrupted = false;
      return { status: 503 };
    }
  },
});
const owner = () => storyAccountId() === accounts.accounts[0]!.id;
routes.push(
  {
    method: 'GET',
    path: '/v1/copies',
    story: ({ request }) => {
      const subjectId = new URL(request.url).searchParams.get('subjectId');
      if (!editions.some((edition) => edition.id === subjectId)) return;
      const copies = owner()
        ? [...inventory.values()].filter((copy) => copy.subjectId === subjectId).map((copy) => holdingRow(copy))
        : [];
      return { status: 200, copies, next: null };
    },
  },
  {
    method: 'GET',
    path: /^\/v1\/copies\/0193ef96-[^/]+$/,
    story: ({ request }) => {
      const copy = owner() && inventory.get(new URL(request.url).pathname.split('/').at(-1)!);
      return copy ? { status: 200, copy: holdingRow(copy, true) } : { status: 404, code: 'not_found' };
    },
  },
  {
    method: 'PATCH',
    path: /^\/v1\/copies\/0193ef96-[^/]+$/,
    story: async ({ request }) => {
      const copy = owner() && inventory.get(new URL(request.url).pathname.split('/').at(-1)!);
      if (!copy) return { status: 404, code: 'not_found' };
      const changes = (await request.json()) as CopyConditionPatch & { revision: number };
      if (copy.revision !== changes.revision) return { status: 409, code: 'conflict' };
      const updated = { ...copy, ...changes, revision: copy.revision + 1 };
      inventory.set(copy.id, updated);
      return { status: 200, copy: holdingRow(updated) };
    },
  },
  {
    method: 'POST',
    path: '/v1/copies',
    story: async ({ request }) => {
      if (!inventory.size) return;
      const input = (await request.clone().json()) as Omit<Holding, 'id' | 'revision'>;
      const edition = editions.find((edition) => edition.id === input.subjectId);
      if (!edition) return;
      if (!owner()) return { status: 403, code: 'forbidden' };
      if (input.kind !== 'physical' && ('mediaCondition' in input || 'packagingCondition' in input))
        return { status: 422, code: 'unsupported_library_profile' };
      const copy = { ...input, id: id(32 + inventory.size), revision: 1, subject: summary(edition) };
      inventory.set(copy.id, copy);
      return { status: 201, copy: holdingRow(copy) };
    },
  },
);
