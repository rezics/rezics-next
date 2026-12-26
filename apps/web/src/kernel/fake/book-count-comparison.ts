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

function entry(id: string, title: string, count: number) {
  const reading = literaryFixture().publicRead();
  const { subject } = reading;
  const sample = subject.statements['schema:wordCount']![0]!;
  subject.id = id;
  subject.type = id === archiveEdition ? 'bf:Instance' : 'schema:Book';
  subject.labels = { en: title };
  subject.aliases = {};
  subject.descriptions = {};
  subject.statements = {
    [characters]: [
      {
        ...sample,
        id: catalogueStressId(id === archiveEdition ? 970_139 : 970_140),
        property: { id: characters, data_type: 'quantity' },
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
          { ...context, viewerActions: [{ action: 'statement:propose', operations: ['subject.edit_count'] }] },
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
      if (!key || !contributor(request)) return { status: 403, code: 'forbidden' };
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
