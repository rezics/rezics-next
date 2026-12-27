import type { AtlasDetail, AtlasEvent } from '@rezics/document/atlas';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { crossings } from './lantern-transfer';

const mira = '0193f000-0000-7000-8000-000000000281';
const driver = '0193f000-0000-7000-8000-000000000282';
const bell = '0193f000-0000-7000-8000-000000000283';
const sightings: AtlasEvent[] = [
  {
    key: 'ledger',
    title: 'The ferryman signs the ledger',
    sheet: 'bay',
    marker: 'port',
    branch: 'Ferry',
    at: -5,
    note: 'He remembers Mira collecting her parcel at the dock. The receipt reads −2.',
  },
  {
    key: 'alibi',
    title: 'The driver sees her board',
    sheet: 'bay',
    marker: 'central',
    at: -5,
    note: 'The same entrance seen from the street. Mira disputes this account.',
  },
  { key: 'witness', title: 'A second passenger', sheet: 'old-town', marker: 'east', at: 4 },
  { key: 'rumour', title: 'A voice on the radio', sheet: 'bay', at: -5 },
];

export const chronology: AtlasDetail = {
  ...crossings,
  definition: {
    ...crossings.definition,
    events: [
      ...[...crossings.definition.events, ...sightings].map((event) => ({
        ...event,
        subjectId: event.key === 'call' ? driver : mira,
        ...(event.key === 'ticket' ? { from: -7, until: -3 } : {}),
      })),
      ...['central', 'stop-15', 'former-stop', 'reunion'].map((marker) => ({
        key: 'bell-' + marker,
        title: 'The bell rings',
        at: 7,
        sheet: 'bay',
        marker,
        subjectId: bell,
      })),
    ],
  },
};

export function prepareParticipants() {
  const previous = globalThis.fetch;
  const read: typeof fetch = Object.assign(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin !== storyKernelOrigin || url.pathname !== '/v1/subjects/previews') return previous(input, init);
    const ids = url.searchParams.get('ids')?.split(',');
    return Response.json({
      previews: [mira, driver, bell]
        .filter((id) => ids?.includes(id))
        .map((original) => ({
          original,
          summary: {
            id: original,
            label: {
              value: original === mira ? 'Mira Vale' : original === driver ? 'The night driver' : 'Station bell',
            },
            types: [original === bell ? 'schema:Thing' : 'schema:Person'],
            cover: null,
          },
          typeLabel: original === bell ? 'Object' : 'Person',
          artwork: [],
        })),
    });
  }, previous);
  globalThis.fetch = read;
  return () => {
    if (globalThis.fetch === read) globalThis.fetch = previous;
  };
}
