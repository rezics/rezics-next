import { planReads, platformRegistry, type CompositionDocument, type PageContinuation } from '@rezics/composition';
import demoFixtures from '../fixtures.json';
import type { SubjectPageData } from '../../features/pages/subject';
import type { Fixtures, KernelRecording } from '../fake';
import type { FakeRoute } from '../fake-modules.ts';

export const continuationSubject = { id: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e91', label: 'Continuation example' };
const subject = {
  id: continuationSubject.id,
  type: 'schema:Book',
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
function editions(later: boolean, limit: number) {
  return {
    links: Array.from({ length: later ? Math.min(3, limit) : limit }, (_, index) => {
      const subject = `0192f3a0-6c1e-7b2a-9d4e-${String(index + (later ? 100 : 1)).padStart(12, '0')}`;
      const label = `${later ? 'Later' : 'First'} edition ${index + 1}`;
      return {
        subject,
        label,
        type: 'schema:Book',
        property: 'schema:exampleOfWork',
        summary: {
          id: subject,
          type: 'schema:Book',
          types: ['schema:Book', 'schema:CreativeWork', 'schema:Thing'],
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
      continuation.cursor !== nextCursor ||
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
    page.reads[key] = { status: 200, body: editions(read.cursor === nextCursor, read.limit) };
  return { status: 200, ...page, ...(continuation ? { continuation } : {}) };
}

// The canonical-address fallback still reads the subject directly.
const demoSubject = () => ({ status: 200, subject, account: null, related: {} });

export const routes: FakeRoute[] = [
  { method: 'POST', path: '/v1/pages:read', story: demoPage, fixture: demoPage },
  { method: 'GET', path: `/v1/subjects/${subject.id}`, story: demoSubject, fixture: demoSubject },
];
