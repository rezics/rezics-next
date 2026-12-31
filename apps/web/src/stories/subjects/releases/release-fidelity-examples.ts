import { relationActions } from '../../../kernel/fake/catalogue-actions';
import { readStatementEditor } from '../../../features/catalogue/statement-editor';
import { createKernelClient, type SubjectRead } from '@rezics/client';
import { GREGORIAN_CALENDAR } from '../../../subject/time-presentation';
import definitions from '../../../kernel/recorded/definitions-release.json';
import { readReleaseFidelity } from '../../../features/catalogue/release-fidelity/read';
import type { ReleaseFidelityTransport } from '../../../features/catalogue/release-fidelity/view';
const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
export const visitRelease = id(1),
  visitTarget = id(2),
  visitWork = id(3),
  visitContext = id(4);
const source = visitRelease,
  target = visitTarget,
  work = visitWork,
  selectedContext = visitContext;

/** Actual released definitions; only native response data is supplied by this bounded producer. */
export function releaseVisitExample(context = selectedContext, type = 'wd:Q20631656', locale = 'en', varied = false) {
  const companions = new Map(
    Array.from(
      { length: 22 },
      (_, index) =>
        [
          index === 0 ? target : id(1000 + index),
          `Lantern Bay · 1.${1 - Math.floor(index / 12)}.${2 - Math.floor((index % 12) / 4)} · ${['Windows', 'macOS', 'Linux', 'Switch'][index % 4]} · 日本語`,
        ] as const,
    ),
  );
  const calls: { path: string; cursor: string | null; session: string | null; context: string | null }[] = [];
  const statement = (n: number, property: string, value: unknown) => ({
    id: id(n),
    rank: 'normal',
    property: { id: property, data_type: 'wikibase-item' },
    value,
    qualifiers: ['rezics:releaseSupersedes', 'wdt:P155'].includes(property)
      ? [
          {
            property: { id: 'schema:sameAs', data_type: 'url' },
            value: { type: 'value', content: `https://vndb.org/r${n}` },
          },
        ]
      : [],
    references: [
      {
        parts: [
          {
            property: { id: 'schema:url', data_type: 'url' },
            value: { type: 'value', content: 'https://source.example/exact-release' },
          },
        ],
      },
    ],
    rezics: { release: definitions.digest, revision: 1 },
  });
  const subject = {
    id: source,
    type,
    context,
    release: definitions.digest,
    revision: 1,
    labels: {
      en: varied ? 'Lantern Bay · 1.2.0 · Windows · 日本語' : 'Long release title 日本語の長い題名 繁體中文版本',
    },
    descriptions: {},
    aliases: {},
    resolution: {},
    relationCounts: {},
    statements: {
      'schema:inLanguage': [
        {
          ...statement(13, 'schema:inLanguage', { type: 'value', content: 'ja' }),
          property: { id: 'schema:inLanguage', data_type: 'string' },
        },
      ],
      'schema:url': [
        {
          ...statement(14, 'schema:url', { type: 'value', content: 'https://vndb.org/r123' }),
          property: { id: 'schema:url', data_type: 'url' },
        },
      ],
      'schema:exampleOfWork': [statement(10, 'schema:exampleOfWork', { type: 'value', content: work })],
      'schema:datePublished': [
        {
          ...statement(11, 'schema:datePublished', {
            type: 'value',
            content: { time: '+2024-05-00T00:00:00Z', precision: 10, calendarmodel: GREGORIAN_CALENDAR },
          }),
          property: { id: 'schema:datePublished', data_type: 'time' },
        },
      ],
    },
    sourceRecords: [{ name: 'Exact catalogue', url: 'https://source.example/catalogue' }],
  } as unknown as SubjectRead['subject'];
  let removed = false,
    concealed = false,
    unavailable = false,
    streamFailure = 0;
  let reads = 0;
  const transport = (canPropose = false) => {
    const nativeSession = `native-current-session-${++reads}`;
    return {
      fetch: (async (input, init) => {
        const request = input instanceof Request ? input : new Request(String(input), init);
        const url = new URL(request.url);
        calls.push({
          path: url.pathname,
          cursor: url.searchParams.get('cursor'),
          session: request.headers.get('rezics-session-token'),
          context: url.searchParams.get('context'),
        });
        if (url.pathname.endsWith('/viewerActions'))
          return relationActions(request, await request.json(), [source], canPropose);
        if (url.pathname.endsWith('/definitions/active') || url.pathname.includes('/definitions/releases/'))
          return Response.json(definitions);
        const detailId = url.pathname.split('/').at(-1)!;
        const labelFor = (key: string) => (varied ? companions.get(key) : 'Companion release 文庫');
        const labels = { en: labelFor(target) };
        const related = {
          [target]: { type, labels: concealed ? {} : labels },
          [work]: {
            type: type === 'bf:Instance' ? 'schema:Book' : 'schema:VideoGame',
            labels: { en: varied ? 'Lantern Bay' : 'Original work 原作' },
          },
        };
        if (url.pathname.endsWith('/relations') || url.pathname.endsWith('/links')) {
          if (streamFailure) return Response.json({}, { status: streamFailure });
          const property = url.searchParams.get('property')!;
          const later = url.searchParams.get('cursor') === 'later';
          const rows = Array.from({ length: removed ? 0 : later ? 2 : 20 }, (_, index) => {
            const ordinal = index + (later ? 20 : 0);
            const companion = varied && ordinal > 0 ? id(1000 + ordinal) : target;
            return {
              statement: statement((later ? 200 : 100) + index, property, { type: 'value', content: companion }),
              summary: {
                id: companion,
                type: property === 'schema:associatedMedia' ? 'schema:MediaObject' : type,
                types: [type],
                label: concealed ? undefined : { value: labelFor(companion), language: 'en' },
                creativeWork: true,
                cover: null,
              },
              related: {
                [companion]: { type, label: concealed ? undefined : { value: labelFor(companion), language: 'en' } },
              },
            };
          });
          return Response.json(
            {
              relations: rows,
              links: rows.map((row) => ({
                ...row,
                subject: row.summary.id,
                assertion: row.statement,
                statement: row.statement.id,
              })),
              next: later || removed ? null : 'later',
            },
            { headers: { 'rezics-session-token': nativeSession } },
          );
        }
        if (!url.pathname.endsWith(source) && unavailable) return Response.json({}, { status: 503 });
        const detail = companions.has(detailId);
        return Response.json({
          subject: detail
            ? {
                ...subject,
                id: detailId,
                labels: { en: labelFor(detailId) },
                statements: {
                  'schema:datePublished': [
                    {
                      ...statement(12, 'schema:datePublished', { type: 'somevalue' }),
                      property: { id: 'schema:datePublished', data_type: 'time' },
                    },
                  ],
                },
              }
            : subject,
          related,
          account: null,
          summary: null,
        });
      }) as typeof fetch,
    };
  };
  const client = (canPropose = false) => createKernelClient('https://release.test', transport(canPropose));
  const read: ReleaseFidelityTransport['read'] = (stream, cursor, detail, session, returning) =>
    readReleaseFidelity(client(), 'Bearer reader', {
      id: source,
      context,
      locale,
      stream,
      cursor,
      detail,
      session,
      returning,
    });
  return {
    read,
    transport,
    readFacts: (canPropose: boolean) => readStatementEditor(client(canPropose), { id: source }, 'Bearer reader'),
    calls,
    subject,
    withhold: () => {
      streamFailure = 404;
    },
    unavailable: () => {
      streamFailure = 503;
    },
    remove: () => {
      removed = true;
    },
    conceal: () => {
      concealed = true;
    },
    failTarget: () => {
      unavailable = true;
    },
  };
}
