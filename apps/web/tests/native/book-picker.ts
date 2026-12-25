import { expect } from 'bun:test';
import { expect as browserExpect } from 'playwright/test';
import type { NativeWebStack } from './stack.ts';

/** The shared native stack normally enables general Search. Prove the book path without that grant. */
export async function closeGeneralSearch(stack: NativeWebStack) {
  const closed = await stack.kernel(
    '/v1/platform/exposure/search:close',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  expect(closed.status).toBe(200);
  const control = await stack.kernel('/v1/subjects:suggest?q=Example', {}, 'alice');
  expect(control.status).toBe(403);
  expect(await control.json()).toMatchObject({ code: 'platform_closed' });
}

export async function pickerSubjectIds(stack: NativeWebStack, q: string, picker: 'subject' | 'work') {
  const query = new URLSearchParams({ q, languages: 'en', picker });
  const response = await stack.kernel('/v1/subjects:suggest?' + query, {}, 'alice');
  if (response.status === 503) return [];
  expect(response.status).toBe(200);
  const result = (await response.json()) as { subjects: { id: string }[] };
  return result.subjects.map(({ id }) => id).sort();
}

export async function waitForBookPicker(stack: NativeWebStack, title: string, id: string) {
  await browserExpect
    .poll(() => pickerSubjectIds(stack, title, 'subject'), {
      timeout: 90_000,
      message: 'the released Book appears in the ordinary Subject picker',
    })
    .toContain(id);
}
