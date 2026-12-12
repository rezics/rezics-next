import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { createRecordedKernelFetch } from '../src/kernel/fake.ts';
import recordedPage from '../src/kernel/recorded/subject-page.json';
import { loadSubjectPage } from '../src/features/pages/subject.tsx';

test('the subject page keeps its base kernel request count', async () => {
  const requests: string[] = [];
  const fetchFake = createRecordedKernelFetch({ 'subject-page': recordedPage });
  const client = createKernelClient('https://kernel.invalid', {
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(`${request.method} ${new URL(request.url).pathname}`);
      return fetchFake(request);
    }) as typeof fetch,
  });

  const page = await loadSubjectPage(client, recordedPage.subject);

  expect(page.kind).toBe('page');
  expect(requests).toEqual(['POST /v1/pages:read']);
});
