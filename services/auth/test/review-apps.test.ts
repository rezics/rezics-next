import { expect, test } from 'bun:test';
import { reviewCommand } from '../scripts/review-apps.ts';
import type { ReviewClient } from '../src/developer-apps.ts';

const client = 'app-122e7260-8e02-47b3-b254-23575a22b7a1';
const submitted = {
  owner: 'publisher',
  owner_kind: 'actor',
  app_id: '4d0f03e1-e0fc-4f9e-a97b-c218bea2f790',
  client_id: client,
  submission_id: 'aa81106e-b571-412a-9688-28f5960fd87b',
  name: '文庫',
  platform: 'web',
  redirect_uri: 'https://books.example.test/sign-in',
  status: 'submitted',
  publication: {
    homepage: 'https://books.example.test/',
    privacy: 'https://books.example.test/privacy',
    support: 'https://books.example.test/support',
    listed: false,
  },
  feedback: null,
  claims: ['profile'],
} satisfies ReviewClient;

async function* stdin(text: string) {
  const bytes = Buffer.from(text);
  const split = bytes.indexOf('文') + 1;
  yield bytes.subarray(0, split);
  yield bytes.subarray(split);
}

test('decisions keep the complete inspected submission and require the matching client, state and reason', async () => {
  const file = JSON.stringify(submitted, null, 2) + '\n';
  expect(await reviewCommand(['publish', client], stdin(file))).toEqual({
    kind: 'decide',
    review: { ...submitted, decision: 'publish' },
  });
  expect(await reviewCommand(['reject', client, 'policy'], stdin(file))).toEqual({
    kind: 'decide',
    review: { ...submitted, decision: 'reject', reason: 'policy' },
  });
  const published = { ...submitted, status: 'published' };
  expect(await reviewCommand(['suspend', client, 'callback'], stdin(JSON.stringify(published)))).toEqual({
    kind: 'decide',
    review: { ...published, decision: 'suspend', reason: 'callback' },
  });
  for (const args of [
    ['publish', 'app-' + submitted.app_id],
    ['publish', client, 'policy'],
    ['suspend', client, 'support'],
    ['reject', client],
    ['reject', client, 'free-form'],
  ]) {
    await expect(reviewCommand(args, stdin(file))).rejects.toThrow();
  }
});

test('operator input cannot smuggle a second value, an extra decision or an oversized UTF-8 snapshot', async () => {
  const text = JSON.stringify(submitted);
  for (const file of [
    text.replace('"status":', '"status":"published","status":'),
    JSON.stringify({ ...submitted, claims: ['email', 'email'] }),
    JSON.stringify({ ...submitted, claims: ['library'] }),
    JSON.stringify({ ...submitted, owner_kind: 'organization' }),
    JSON.stringify({ ...submitted, owner_kind: undefined }),
    JSON.stringify({ ...submitted, decision: 'publish' }),
    text.replace('books.example.test/privacy', 'other.example.test/privacy'),
    text.padEnd(8192, ' '), // Fits in UTF-16 units but exceeds the byte budget.
  ]) {
    await expect(reviewCommand(['reject', client, 'policy'], stdin(file))).rejects.toThrow();
  }
});
