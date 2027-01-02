import { createReleasedRelationDirectionResolver } from '@rezics/definitions/contract';
import { bookShowcaseDefinitions } from '../fixtures/book-showcase';
import {
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type PageContinuation,
} from '@rezics/composition';
import demoFixtures from '../fixtures.json';
import type { SubjectPageData } from '../../features/pages/subject';
import type { Fixtures, KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules.ts';

export const continuationSubject = { id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e91', label: 'Continuation example' };
const { release, digest } = bookShowcaseDefinitions;
const property = 'schema:exampleOfWork';
const direction = createReleasedRelationDirectionResolver(release, digest).resolve('schema:Book', property, 'inverse');
const subject = {
  id: continuationSubject.id,
  type: 'schema:Book',
  release: digest,
  revision: 1,
  context: PAGE_GLOBAL_CONTEXT,
  labels: { en: continuationSubject.label, 'zh-Hans': '续页示例' },
  aliases: {},
  descriptions: {},
  statements: {},
};
const fixtures = {
  ...demoFixtures,
  subjects: [...demoFixtures.subjects, subject],
} as unknown as Fixtures;

const nextCursor = 'continuation-next';
export const sparseEditionCursor = 'before-later-editions';
function editions(later: boolean, limit: number) {
  return {
    links: Array.from({ length: later ? Math.min(3, limit) : limit }, (_, index) => {
      const subject = `0192f3a0-6c1e-7b2a-9d4e-${String(index + (later ? 100 : 1)).padStart(12, '0')}`;
      const statement = subject.replace('9d4e', '9d5f');
      const label = `${later ? 'Later' : 'First'} edition ${index + 1}`;
      return {
        subject,
        label,
        type: 'bf:Instance',
        property,
        statement,
        assertion: {
          id: statement,
          rank: 'normal',
          property: { id: property, data_type: 'wikibase-item' },
          value: { type: 'value', content: continuationSubject.id },
          qualifiers: [],
          references: [],
          rezics: { release: digest, revision: 1 },
        },
        summary: {
          id: subject,
          type: 'bf:Instance',
          types: ['bf:Instance', 'schema:CreativeWork', 'schema:Thing'],
          label: { value: label, language: 'en' },
          creativeWork: true,
          cover: null,
        },
      };
    }),
    count: { value: 15, exact: true },
    next: later ? null : nextCursor,
  };
}

async function demoPage({ request }: { request: Request }): Promise<KernelRecording | undefined> {
  const input = (await request.clone().json()) as {
    target?: { subject?: string; view?: string };
    stream?: string;
    continuation?: PageContinuation;
  };
  if (input.target?.subject !== subject.id) return;
  // Relations stories supply their own independent windows on the same demo Subject.
  const continuation = input.target.view === 'editions' ? input.continuation : undefined;
  if (
    continuation &&
    (continuation.node !== 'editions' ||
      (continuation.cursor !== nextCursor && continuation.cursor !== sparseEditionCursor) ||
      (input.stream !== undefined && input.stream !== continuation.node))
  )
    return { status: 400, code: 'invalid_cursor' };
  const { pageRead } = await import('../fake');
  const response = await pageRead(fixtures, request);
  const page = (await response.json()) as SubjectPageData;
  if (response.status !== 200) return { status: response.status, __responseBody: page };
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: subject.id,
    ...(continuation ? { continuation } : {}),
  });
  const key = plan.nodes.editions;
  const read = key && plan.reads[key];
  if (key && read && read.kind === 'links' && read.property === 'schema:exampleOfWork')
    page.reads[key] = {
      status: 200,
      body:
        read.cursor === sparseEditionCursor
          ? { links: [], next: nextCursor, count: { value: 15, exact: true } }
          : editions(read.cursor === nextCursor, read.limit),
    };
  return {
    status: 200,
    ...page,
    catalogue: { state: 'released', type: subject.type, digest, definitions: release, directions: [direction] },
    ...(continuation ? { continuation } : {}),
  };
}

// The canonical-address fallback still reads the subject directly.
const demoSubject = () => ({ status: 200, subject, account: null, related: {} });

export const routes: FakeRoute[] = [
  { method: 'POST', path: '/v1/pages:read', story: demoPage, fixture: demoPage },
  { method: 'GET', path: `/v1/subjects/${subject.id}`, story: demoSubject, fixture: demoSubject },
];
