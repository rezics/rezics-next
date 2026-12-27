import type { SubjectRead } from '@rezics/client';
import type { SnakInput } from '../../features/catalogue/statement-editor';
import type { CountChange } from '../../features/catalogue/book-counts';
import { candidateContext } from '../../features/catalogue/candidate-context';
import type { KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules';
import { catalogueStressId } from '../fixtures/book-catalogue-stress';
import { catalogueContributor } from './catalogue-actions';
import { literaryFixture, literaryRelease } from './catalogue-literary-profile';
import { prepareAfterwordOpening } from './hosted-book-release-story';
import { storyAccountId } from './identities';

export const archiveWork = catalogueStressId(970_137);
export const archiveEdition = catalogueStressId(970_138);
const characters = 'rezics:characterCount';

export const serialEditionTitle = 'The Lantern Ships · Online edition';
const serial = {
  kind: 'publication',
  catalogueId: catalogueStressId(970_141),
  revisionId: catalogueStressId(970_142),
  sourceRevisionId: catalogueStressId(970_143),
  title: 'The Lantern Ships · Harbour serial',
};

function entry(id: string, title: string, count: number, property = characters) {
  const reading = literaryFixture().publicRead();
  const { subject } = reading;
  const sample = subject.statements['schema:wordCount']![0]!;
  subject.id = id;
  subject.type = id === archiveEdition ? 'bf:Instance' : 'schema:Book';
  subject.labels = { en: title };
  subject.aliases = {};
  subject.descriptions = {};
  subject.statements = {
    [property]: [
      {
        ...sample,
        id: catalogueStressId(id === archiveEdition ? 970_139 : 970_140),
        property: { id: property, data_type: 'quantity' },
        value: { type: 'value', content: { amount: `+${count}`, unit: '1' } },
        references: [],
      },
    ],
  };
  return reading;
}

function visit() {
  const readings = new Map<string, SubjectRead>([
    [archiveWork, entry(archiveWork, 'Archive notes', 47)],
    [archiveEdition, entry(archiveEdition, 'Archive notes · Expanded edition', 0)],
  ]);
  return {
    readings,
    opening: prepareAfterwordOpening([...readings.keys()]),
    receipts: new Map<string, KernelRecording>(),
    attempts: 0,
    chapters: 0,
    serialState: 'available' as 'available' | 'expired-page' | 'read-only',
  };
}

let active: ReturnType<typeof visit> | undefined;

export function prepareArchiveComparison() {
  const current = visit();
  active = current;
  return () => {
    current.opening.close();
    if (active === current) active = undefined;
  };
}

export function prepareSerialCheck() {
  const close = prepareArchiveComparison();
  active!.readings.set(archiveEdition, entry(archiveEdition, serialEditionTitle, 40, 'rezics:chapterCount'));
  active!.chapters = 39;
  return close;
}

export function changeSerialCheck(state: 'expired-page' | 'restricted' | 'read-only') {
  if (!active?.chapters) throw new Error('Open the serial first.');
  const visit = active;
  if (state === 'restricted') visit.chapters = 38;
  else visit.serialState = state;
  return () => visit.attempts;
}

export function withdrawArchiveOpening() {
  if (!active) throw new Error('Open the archive comparison before withdrawing its publication.');
  const current = active;
  current.opening.withdraw();
  return () => current.attempts;
}

function contributor(request: Request) {
  return (
    storyAccountId() === catalogueContributor && request.headers.get('authorization') === 'Bearer recorded-story-token'
  );
}

const path = `/v1/subjects/(${archiveWork}|${archiveEdition})`;
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: `/v1/subjects/${archiveEdition}/hostedCatalogues`,
    story: ({ request }) => {
      if (!active?.chapters) return;
      const query = new URL(request.url).searchParams;
      if (request.headers.has('authorization') || query.get('includeTitle') !== '1') return { status: 403 };
      const cursor = query.get('cursor');
      if (cursor && cursor !== 'more-originals') return { status: 400 };
      if (cursor && active.serialState === 'expired-page') {
        active.serialState = 'available';
        return { status: 400, code: 'invalid_cursor' };
      }
      return {
        status: 200,
        subjectId: archiveEdition,
        items: cursor ? [{ ...serial, threadId: null }] : [],
        nextCursor: cursor ? null : 'more-originals',
      };
    },
  },
  {
    method: 'GET',
    path: `/v1/hostedCatalogues/${serial.catalogueId}`,
    story: ({ request }) => {
      if (!active?.chapters) return;
      const query = new URL(request.url).searchParams;
      if (
        request.headers.has('authorization') ||
        query.get('includeTitle') !== '1' ||
        query.get('includeEstimates') !== '1' ||
        query.has('revisionId')
      )
        return { status: 403 };
      return {
        status: 200,
        ...serial,
        headers: { 'rezics-manuscript-opening': catalogueStressId(970_144) },
        estimates: { chapterCount: active.chapters },
      };
    },
  },
  {
    method: 'GET',
    path: new RegExp(`^${path}$`),
    story: ({ match }) => {
      const read = active?.readings.get(match![1]!);
      if (read) return { status: 200, ...read };
    },
  },
  {
    method: 'POST',
    path: '/v1/viewerActions',
    story: async ({ request }) => {
      if (!active || !contributor(request)) return;
      const { resources } = (await request.json()) as { resources: { type: string; id: string }[] };
      const [subject, context] = resources;
      if (
        resources.length !== 2 ||
        subject?.type !== 'semantic.subject' ||
        !active.readings.has(subject.id) ||
        context?.type !== 'semantic.context' ||
        context.id !== candidateContext
      )
        return;
      return {
        status: 200,
        resources: [
          { ...subject, viewerActions: [] },
          {
            ...context,
            viewerActions:
              active.serialState === 'read-only'
                ? []
                : [{ action: 'statement:propose', operations: ['subject.edit_count'] }],
          },
        ],
      };
    },
  },
  {
    method: 'PATCH',
    path: new RegExp(`^${path}/counts$`),
    story: async ({ request, match }) => {
      const current = active;
      const read = current?.readings.get(match![1]!);
      if (!current || !read) return;
      current.attempts++;
      const key = request.headers.get('idempotency-key');
      if (!key || !contributor(request) || current.serialState === 'read-only')
        return { status: 403, code: 'forbidden' };
      const receipt = current.receipts.get(key);
      if (receipt) return receipt;
      const { property, expectedCandidate, statement } = (await request.json()) as CountChange;
      const { subject } = read;
      if ((subject.statements[property]?.[0]?.id ?? null) !== expectedCandidate)
        return { status: 412, code: 'precondition_failed' };
      const candidate = statement ? crypto.randomUUID() : null;
      subject.revision++;
      if (statement && candidate) {
        const part = ({ property, value }: SnakInput) => ({
          property: { id: property.id, data_type: literaryRelease.properties[property.id]!.datatype },
          value,
        });
        subject.statements[property] = [
          {
            ...part(statement),
            id: candidate,
            rank: 'normal',
            qualifiers: (statement.qualifiers ?? []).map(part),
            references: statement.references.map((source, index) => ({
              hash: String(index),
              parts: source.parts.map(part),
            })),
            rezics: { release: subject.release, revision: subject.revision },
          },
        ];
      } else delete subject.statements[property];
      const response = { status: 200, subject: subject.id, property, candidate, revision: subject.revision };
      current.receipts.set(key, response);
      return response;
    },
  },
];
