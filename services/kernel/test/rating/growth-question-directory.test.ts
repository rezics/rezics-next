import { expect, test } from 'bun:test';
import type { WorkQuestionDirectory } from '@rezics/client';
import { assertGrowthAccessPaths, checkGrowth } from '../support/growth.ts';
import {
  createGrowthQuestionDirectoryFixture,
  DIRECTORY_SELECTED_PREFIX,
  QUESTION_DIRECTORY_SCALES,
  QUESTION_DIRECTORY_STANDARD_ID,
  type DirectoryQuestion,
} from './support/growth-question-directory-fixture.ts';

type Scenario = 'first' | 'deep' | 'terminal-empty' | 'denied-current-authority';
type GrowthAxis = 'unrelated-catalogue' | 'measurement-identity' | 'closed-global-denial-history';
type DirectoryPage = { readonly ratingQuestions: readonly DirectoryQuestion[]; readonly next: string | null };

const scenarios: readonly Scenario[] = ['first', 'deep', 'terminal-empty', 'denied-current-authority'];
const axes: readonly GrowthAxis[] = ['unrelated-catalogue', 'measurement-identity', 'closed-global-denial-history'];
const unrelatedPrefix: Readonly<Record<Scenario, string>> = {
  first: 'f0000000-0000-7000-8000-',
  deep: '40000000-0000-7000-8000-',
  'terminal-empty': '40000000-0000-7000-8000-',
  'denied-current-authority': '40000000-0000-7000-8000-',
};
const standardQuestion: DirectoryQuestion = {
  id: QUESTION_DIRECTORY_STANDARD_ID,
  revision: 1,
  label: 'How much did you like this work?',
  grain: 'work',
  scale: { min: 0, max: 20, displayStep: 1 },
};

function pagePath(cursor: string): string {
  return `/v1/rating-questions?limit=20&cursor=${encodeURIComponent(cursor)}`;
}

function recordSerializedBytes(samples: Map<number, number[]>, scale: number, body: string): void {
  const bytes = samples.get(scale) ?? [];
  bytes.push(new TextEncoder().encode(body).byteLength);
  samples.set(scale, bytes);
}

async function page(response: Response, status = 200, observeBody?: (body: string) => void): Promise<DirectoryPage> {
  if (response.status !== status)
    throw new Error(`Expected HTTP ${status}, received ${response.status}: ${await response.clone().text()}`);
  const body = await response.text();
  observeBody?.(body);
  return JSON.parse(body) as DirectoryPage;
}

async function problem(
  response: Response,
  status: number,
  code: string,
  observeBody?: (body: string) => void,
): Promise<void> {
  const body = await response.text();
  observeBody?.(body);
  expect(response.headers.get('content-type')).toContain('application/problem+json');
  expect(response.status).toBe(status);
  expect(JSON.parse(body)).toMatchObject({ status, code, type: `https://rezics.com/problems/${code}` });
}

async function prepareScenario(
  fixture: Awaited<ReturnType<typeof createGrowthQuestionDirectoryFixture>>,
  scenario: Scenario,
): Promise<{ readonly cursor?: string; readonly expected?: readonly DirectoryQuestion[] }> {
  const fixedCount = scenario === 'deep' ? 60 : 20;
  const selected = await fixture.seedQuestionRange(DIRECTORY_SELECTED_PREFIX, 1, fixedCount);

  if (scenario === 'first') return { expected: [standardQuestion, ...selected.slice(0, 19)] };

  const first = await page(await fixture.request('/v1/rating-questions'));
  expect(first.ratingQuestions).toEqual([standardQuestion, ...selected.slice(0, 19)]);
  expect(first.next).toEqual(expect.any(String));

  if (scenario === 'deep') {
    const second = await page(await fixture.request(pagePath(first.next!)));
    expect(second.ratingQuestions).toEqual(selected.slice(19, 39));
    expect(second.next).toEqual(expect.any(String));

    const alternateCredential = await fixture.issueCredential(
      'reader',
      'rating-question-directory-alternate',
      'subject:read realm:read',
    );
    await problem(await fixture.request(pagePath(second.next!), 'outsider'), 400, 'invalid_cursor');
    await problem(await fixture.request(pagePath(second.next!), 'anonymous'), 400, 'invalid_cursor');
    await problem(await fixture.request(pagePath(second.next!), 'reader', alternateCredential), 400, 'invalid_cursor');

    const current = {
      ...selected[39]!,
      revision: 2,
      label: 'Current metadata between pages',
      grain: 'release' as const,
      scale: { min: 2, max: 14, displayStep: 2 },
    };
    await fixture.updateQuestion(current);
    return { cursor: second.next!, expected: [current, ...selected.slice(40, 59)] };
  }

  if (scenario === 'terminal-empty') {
    // The first page emits a cursor after its twentieth consumed key while the last row is its lookahead.
    // Removing that lookahead makes a valid continuation with no rows after the signed position.
    await fixture.database.admin.query('DELETE FROM rating.question WHERE id = $1', [selected[19]!.id]);
    return { cursor: first.next! };
  }

  await fixture.seedCurrentDenial();
  return { cursor: first.next! };
}

function assertNativeEvidence(
  scenario: Scenario,
  name: string,
  samples: Awaited<ReturnType<typeof checkGrowth>>['samples'],
): void {
  expect(samples.map(({ scale }) => scale)).toEqual([...QUESTION_DIRECTORY_SCALES]);
  for (const sample of samples) {
    expect(sample.repetitions).toHaveLength(2);
    expect(sample.backendRepetitions).toHaveLength(2);
    for (const cost of sample.repetitions) {
      const relations = Object.keys(cost.relations);
      expect(relations).toContain('access.resource_denial');
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.blocks).toBeGreaterThan(0);
      // The shared observer keeps SQL failures in the same classification; none is expected for this HTTP result.
      expect(cost.failedStatements ?? {}).toEqual({});

      const questionCost = cost.relations['rating.question'];
      if (scenario === 'denied-current-authority') {
        expect(questionCost).toBeUndefined();
      } else {
        expect(questionCost).toBeDefined();
        expect(questionCost!.rows).toBeLessThanOrEqual(21);
        expect(questionCost!.sequentialScans).toBe(0);
      }
    }
    for (const backends of sample.backendRepetitions) expect(new Set(backends).size).toBe(1);
    for (const statements of sample.statementRepetitions) {
      expect(statements.filter(({ statement }) => /\b(?:INSERT|UPDATE|DELETE|MERGE)\b/i.test(statement))).toEqual([]);
    }
  }

  const relationNames = [
    ...new Set(samples.flatMap((sample) => sample.repetitions.flatMap((cost) => Object.keys(cost.relations)))),
  ];
  assertGrowthAccessPaths(name, samples, relationNames);
}

test('rating-question directory pages retain bounded native Access work across source, identity and authority growth', async () => {
  const fixture = await createGrowthQuestionDirectoryFixture();
  try {
    for (const scenario of scenarios) {
      for (const axis of axes) {
        await fixture.reset();
        // Setup fixes the selected neighbourhood, signed page position and authority state outside observation.
        const prepared = await prepareScenario(fixture, scenario);
        const name = `rating question directory ${scenario} under ${axis}`;
        const serializedBytes = new Map<number, number[]>();
        let currentScale: number = QUESTION_DIRECTORY_SCALES[0]!;
        const report = await checkGrowth(fixture.database, {
          name,
          scales: QUESTION_DIRECTORY_SCALES,
          repetitions: 2,
          includeBackends: true,
          bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
          byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
          indexProbes: 128,
          grow: async (_database, scale, previous) => {
            currentScale = scale;
            if (axis === 'unrelated-catalogue')
              await fixture.seedQuestionRange(
                unrelatedPrefix[scenario],
                previous + 1,
                scale,
                `Unrelated ${scenario} question `,
              );
            else if (axis === 'measurement-identity')
              await fixture.seedMeasurementIdentityRange(unrelatedPrefix[scenario], previous + 1, scale);
            else await fixture.seedClosedDenialHistory(previous + 1, scale);
          },
          operation: async (_database, scale) => {
            // Selection and completion use one real HTTP request in the measured operation. Repeated
            // checkGrowth samples replay this same signed position and viewer credential.
            if (scenario === 'first') {
              const result = await page(await fixture.request('/v1/rating-questions'), 200, (body) =>
                recordSerializedBytes(serializedBytes, currentScale, body),
              );
              expect<unknown>(result.ratingQuestions).toEqual(prepared.expected);
              expect(result.next).toEqual(expect.any(String));
              return result;
            }

            const response = await fixture.request(pagePath(prepared.cursor!));
            if (scenario === 'denied-current-authority') {
              await problem(response, 404, 'not_found', (body) =>
                recordSerializedBytes(serializedBytes, currentScale, body),
              );
              return response.status;
            }
            const result = await page(response, 200, (body) =>
              recordSerializedBytes(serializedBytes, currentScale, body),
            );
            if (scenario === 'terminal-empty') expect(result).toEqual({ ratingQuestions: [], next: null });
            else {
              expect<unknown>(result.ratingQuestions).toEqual(prepared.expected);
              expect(result.next).toEqual(expect.any(String));
            }
            return result;
          },
        });
        expect([...serializedBytes.keys()]).toEqual([...QUESTION_DIRECTORY_SCALES]);
        for (const samples of serializedBytes.values()) {
          expect(samples.length).toBeGreaterThanOrEqual(2);
          expect(new Set(samples).size).toBe(1);
        }
        assertNativeEvidence(scenario, name, report.samples);
      }
    }
  } finally {
    await fixture.close();
  }
}, 1_800_000);

test('a Work continuation seeks past unrelated earlier captions in 10,000 different communities', async () => {
  const fixture = await createGrowthQuestionDirectoryFixture();
  const name = 'Work question prefix across Realm homes';
  const path = '/v1/rating-questions/work?prefix=Z&limit=20';
  const read = async (url: string): Promise<WorkQuestionDirectory> => {
    const response = await fixture.request(url, 'anonymous');
    if (response.status !== 200) throw new Error(`Work directory ${response.status}: ${await response.text()}`);
    return response.json();
  };
  let continuation = '';
  try {
    const report = await checkGrowth(fixture.database, {
      name,
      // One unit is a full 20-community page.
      scales: [20, 100, 500],
      repetitions: 2,
      includeBackends: true,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      // One range, two Realm and revision pairs, plus definition, caption and lifecycle points per result.
      indexProbes: 1 + 7 * 20,
      grow: async ({ admin }, scale, previous) => {
        // Fix both the selected and lookahead keys. All later insertions precede the prefix.
        await admin.query(
          `WITH ids AS MATERIALIZED (
             SELECT n, lpad(to_hex(n), 4, '0') || '00000000' AS suffix
             FROM generate_series($1::integer, $2::integer) AS n
           ), realms AS (
             INSERT INTO community.realm(route, realm_id, state, visibility, head_revision_id, created_at, creator)
             SELECT n, ('a0000000-0000-7000-8000-' || suffix)::uuid, 'active', 'public',
                    ('b0000000-0000-7000-8000-' || suffix)::uuid, transaction_timestamp(), $3
             FROM ids RETURNING route, realm_id, head_revision_id, created_at, creator
           ), revisions AS (
             INSERT INTO community.realm_revision(route, realm_id, revision_id, title, summary, visibility, created_at, author)
             SELECT route, realm_id, head_revision_id, 'Club', 'Books', 'public', created_at, creator
             FROM realms RETURNING route, realm_id, author
           )
           INSERT INTO rating.question(id, owner_id, realm_id, meaning, revision, label, grain, minimum_units, maximum_units, step_units)
           SELECT ('c0000000-0000-7000-8000-' || suffix)::uuid, author, realm_id, 'Pacing', 1,
                  CASE WHEN n <= 41 THEN 'Z pacing' ELSE 'Earlier caption' END, 'work', 1, 5, 1
           FROM revisions JOIN ids ON revisions.route = ids.n`,
          [previous * 20 + 1, scale * 20, fixture.accountIds.reader],
        );
        if (!previous) {
          const first = await read(path);
          expect(first.rows).toHaveLength(20);
          expect(first.next).toBeString();
          continuation = path + '&cursor=' + encodeURIComponent(first.next!);
        }
      },
      operation: async () => {
        const page = await read(continuation);
        expect(page.next).toBeString();
        expect(
          page.rows.map(({ question, community }) => {
            expect(question.realmId).toBe(community.id);
            return Number.parseInt(community.id.slice(24, 28), 16);
          }),
        ).toEqual(Array.from({ length: 20 }, (_, index) => index + 21));
        return page;
      },
    });
    assertGrowthAccessPaths(name, report.samples, [
      'rating.question_label_head',
      'rating.question',
      'community.realm',
      'community.realm_revision',
    ]);
    for (const sample of report.samples) {
      for (const cost of sample.repetitions) {
        expect(cost.relations['rating.question_label_head']!.rows).toBeLessThanOrEqual(41);
        expect(cost.relations['rating.question']!.rows).toBeLessThanOrEqual(20);
      }
      for (const backends of sample.backendRepetitions) expect(new Set(backends).size).toBe(1);
    }
  } finally {
    try {
      await fixture.database.admin.query(
        `WITH revisions AS (
           DELETE FROM community.realm_revision WHERE author = $1 RETURNING route, realm_id
         )
         DELETE FROM community.realm r USING revisions v
         WHERE r.creator = $1 AND r.route = v.route AND r.realm_id = v.realm_id`,
        [fixture.accountIds.reader],
      );
    } finally {
      await fixture.close();
    }
  }
}, 180_000);
