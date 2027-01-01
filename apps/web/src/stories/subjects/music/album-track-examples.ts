import { createKernelClient, type KernelClient, type SubjectRead } from '@rezics/client';
import { bundledRelease } from '@rezics/definitions/bundled';
import { candidateContext } from '../../../subject/candidates';
import { readAlbumTracks, type AlbumTrackAddress } from '../../../features/catalogue/album-track-reader/model';

type Endpoint = ReturnType<KernelClient['subjects']>;
type Members = NonNullable<Awaited<ReturnType<Endpoint['members']['get']>>['data']>;
export const exampleAlbum = '00000000-0000-4000-8000-00000000a201';
export const exampleRecording = '00000000-0000-4000-8000-00000000a202';
export const exampleOtherRecording = '00000000-0000-4000-8000-00000000a203';
export const examplePart = '00000000-0000-4000-8000-00000000a204';
const exampleSecondPart = '00000000-0000-4000-8000-00000000a205';
export const exampleArtist = '00000000-0000-4000-8000-00000000a206';
export const exampleAddress: AlbumTrackAddress = { id: exampleAlbum, context: candidateContext };
export type AlbumTrackExample =
  | 'sparse'
  | 'admitted'
  | 'unconfigured'
  | 'empty'
  | 'withheld'
  | 'continuation-unavailable';

/** Source examples supply a configured Release explicitly. They do not publish a native music vocabulary. */
export function albumTrackExample(scenario: AlbumTrackExample = 'admitted', locale = 'en') {
  const release = structuredClone(bundledRelease);
  // This configured source example exposes only the part stream it supplies.
  delete release.properties['wdt:P1433'];
  delete release.properties['schema:track'];
  release.types['schema:MusicRecording'] = {
    iri: 'https://schema.org/MusicRecording',
    labels: { en: 'recording' },
    mappings: [],
    bases: ['schema:CreativeWork'],
    properties: ['wdt:P361'],
    facets: [],
  };
  const property = release.properties['wdt:P361']!;
  property.targets = ['schema:MusicAlbum'];
  property.qualifiers = ['schema:position', 'wdt:P518', 'schema:byArtist'];
  property.relation = { ...property.relation, group: 'membership', order: 'position', slotKey: 'wdt:P518' };
  const publicRead: SubjectRead = {
    subject: {
      id: exampleAlbum,
      type: 'schema:MusicAlbum',
      revision: 1,
      release: `sha256:${'0'.repeat(64)}`,
      context: candidateContext,
      labels: { en: 'Harbour sessions' },
      descriptions: {},
      aliases: {},
      statements: {},
      sourceRecords: [],
      relationCounts: {},
      resolution: {},
    },
    account: null,
    summary: null,
    related: {},
  };
  const assertion = (n: number, position: string): NonNullable<Members['members'][number]['statement']> => ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    rank: 'normal',
    property: { id: 'wdt:P361', data_type: 'wikibase-item' },
    value: { type: 'value', content: exampleAlbum },
    qualifiers: [
      { property: { id: 'schema:position', data_type: 'string' }, value: { type: 'value', content: position } },
      {
        property: { id: 'wdt:P518', data_type: 'wikibase-item' },
        value: { type: 'value', content: n === 3 ? exampleSecondPart : examplePart },
      },
      { property: { id: 'source:unknownPosition', data_type: 'string' }, value: { type: 'value', content: 'A-02?' } },
      ...(n === 3
        ? [
            {
              property: { id: 'schema:byArtist', data_type: 'wikibase-item' as const },
              value: { type: 'value' as const, content: exampleArtist },
            },
          ]
        : []),
    ],
    rezics: { release: publicRead.subject.release, revision: 1 },
    references: [
      {
        hash: 'album-example-reference',
        parts: [
          {
            property: { id: 'schema:datePublished', data_type: 'time' },
            value: { type: 'value', content: { time: '+2024-00-00T00:00:00Z', precision: 9 } },
          },
        ],
      },
    ],
  });
  const native = (holder: string, n: number, position: string): Members['members'][number] => ({
    id: assertion(n, position).id,
    holder,
    target: { family: 'subject', id: holder },
    statement: assertion(n, position),
    summary: {
      id: holder,
      type: 'schema:MusicRecording',
      label: { value: 'Harbour', language: 'en' },
      types: ['schema:MusicRecording', 'schema:CreativeWork'],
      creativeWork: true,
      cover: null,
    },
    related: {
      [n === 3 ? exampleSecondPart : examplePart]: {
        id: n === 3 ? exampleSecondPart : examplePart,
        type: 'schema:CreativeWork',
        types: ['schema:CreativeWork'],
        creativeWork: true,
        cover: null,
        label: { value: n === 3 ? 'Disc 2' : 'Disc 1', language: 'en' },
      },
      ...(n === 3
        ? {
            [exampleArtist]: {
              id: exampleArtist,
              type: 'schema:Person',
              types: ['schema:Person'],
              creativeWork: false,
              cover: null,
              label: { value: 'Mara Lin', language: 'en' },
            },
          }
        : {}),
    },
  });
  const collection: Members['collection'] = {
    id: exampleAlbum,
    type: 'schema:MusicAlbum',
    revision: 1,
    context: candidateContext,
    release: publicRead.subject.release,
    direction: 'inverse',
    property: 'wdt:P361',
    capabilities: ['album'],
  };
  const first: Members = {
    collection,
    members:
      scenario === 'empty'
        ? []
        : [native(exampleRecording, 1, '2'), native(exampleOtherRecording, 2, '1'), native(exampleRecording, 3, '1')],
    count: { value: 4, exact: false },
    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: false },
    next: scenario === 'sparse' ? 'opaque:album/empty' : 'opaque:album/next',
  };
  const last: Members = {
    collection,
    members: [native(exampleOtherRecording, 4, '3')],
    freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
    next: null,
  };
  const calls: URL[] = [];
  let continuationAvailable = scenario !== 'continuation-unavailable';
  let response: Members | undefined;
  let status: number | undefined;
  if (scenario === 'unconfigured') delete release.types['schema:MusicAlbum'];
  const exampleFetch: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const request = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(request.url);
      calls.push(url);
      const json = (data: unknown, code = 200) =>
        new Response(JSON.stringify(data), { status: code, headers: { 'content-type': 'application/json' } });
      if (url.pathname === `/v1/subjects/${exampleAlbum}`) return json(publicRead);
      if (url.pathname.endsWith('/members')) {
        if (scenario === 'withheld') return json({}, 403);
        if (status !== undefined) return json({}, status);
        if (response) return json(response);
        if (scenario === 'sparse' && url.searchParams.get('cursor') === 'opaque:album/empty')
          return json({ ...last, members: [], next: 'opaque:album/next' });
        if (url.searchParams.has('cursor')) return continuationAvailable ? json(last) : json({}, 503);
        return json(first);
      }
      return json({}, 404);
    },
    { preconnect: fetch.preconnect },
  );
  const client = createKernelClient('https://album.example', { fetch: exampleFetch });
  return {
    release,
    first,
    last,
    client,
    calls,
    publicRead,
    read: (address = exampleAddress) => readAlbumTracks(client, release, address, locale),
    recover: () => {
      continuationAvailable = true;
    },
    respond: (page: Members) => {
      response = page;
    },
    fail: (code: number) => {
      status = code;
    },
  };
}
