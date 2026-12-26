import { expect, test } from 'bun:test';
import {
  checkoutSessionIdFromUrl,
  FIRST_PUBLIC_JOURNEYS,
  publicFields,
  runJourney,
  summarizeWalk,
  walkStripeOrigin,
  type JourneyWalkRow,
} from './support/commerce-library-journeys.ts';

test('walk evidence keeps all twenty-six Commerce and Library scenarios', () => {
  const rows: JourneyWalkRow[] = FIRST_PUBLIC_JOURNEYS.map((journey) => ({
    journey: journey.id,
    title: journey.title,
    result: 'FAIL',
    revision: '4634deb2ed9def2f2e57bb3aa8b370c52880ad4b',
    utc: '2026-11-07T03:10:51.023Z',
    elapsedSeconds: 144,
    persona: 'setup',
    firstDiffering: {
      command: 'seeded walk setup',
      expected: 'admitted seeded walk setup',
      observed: 'seed exited 1: Cross-media vndb/entry_meta exceeded its bounded scan',
    },
    evidence: '.temp/commerce-walk/results.json',
    steps: [],
    pages: [...journey.pages],
  }));
  const report = publicFields(summarizeWalk(rows[0]!.revision, rows)) as { rows: JourneyWalkRow[]; passing: number };
  expect(FIRST_PUBLIC_JOURNEYS).toHaveLength(26);
  expect(report.rows).toHaveLength(26);
  expect(report.rows.at(-1)?.journey).toBe('follower-counts');
  expect(report.passing).toBe(0);
});

test('walk checkout URLs yield the hosted session and loopback Stripe origin', () => {
  expect(checkoutSessionIdFromUrl('https://checkout.stripe.com/c/pay/cs_000000000001')).toBe('cs_000000000001');
  expect(checkoutSessionIdFromUrl('https://checkout.stripe.com/c/pay/cs_test_walkSession')).toBe('cs_test_walkSession');
  expect(checkoutSessionIdFromUrl('https://example.org/c/pay/cs_test_walkSession')).toBeUndefined();
  expect(checkoutSessionIdFromUrl('https://checkout.stripe.com/c/pay/cs_live_offStack')).toBeUndefined();
  expect(walkStripeOrigin({ STRIPE_API_HOST: 'http://127.0.0.1:18765' })).toBe('http://127.0.0.1:18765');
  expect(walkStripeOrigin({ STRIPE_API_HOST: 'https://api.stripe.com' })).toBeUndefined();
});

test('the anonymous visit omits the previous reader credential and keeps protected data out of evidence', async () => {
  const readers: (string | undefined)[] = [];
  const row = await runJourney(
    {
      kernel: {
        origin: 'http://127.0.0.1:4100',
        async call(method, path, options) {
          readers.push(options?.bearer);
          return {
            method,
            path,
            command: `${method} ${path}`,
            status: options?.bearer ? 200 : 401,
            headers: {},
            value: { body: 'private document', checkoutUrl: 'private checkout' },
          };
        },
      },
      identities: { workId: 'work' },
      owner: { accountId: 'owner', bearer: 'reader' },
      other: { accountId: 'other', bearer: 'other' },
      revision: 'fixture',
    },
    'continue',
  );
  expect(row.result).toBe('PASS');
  expect(readers).toEqual(['reader', undefined]);
  expect(row.steps.map((step) => step.observed)).toEqual([{}, {}]);
});
