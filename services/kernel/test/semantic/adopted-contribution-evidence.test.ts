import { expect, test } from 'bun:test';
import { readAdoptedContributionEvidence } from '../../src/semantic/adopted-contribution-evidence.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

test('delayed adoption evidence requires the ordinary candidate to remain selected', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const contributor = author.actor.accountId;
    const editor = system.actors.other.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT, contributor, ['statement:propose']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, editor, ['context:accept', 'context:adopt']);

    async function post(path: string, body: unknown, status: number, other = true) {
      const response = await fixture.call('POST', path, body, { other });
      expect(response.status, JSON.stringify(response.value)).toBe(status);
      return response.value;
    }

    const created = await post(
      '/v1/subjects',
      { type: 'schema:Person', labels: { en: 'Delayed contribution evidence' } },
      201,
    );
    const subjectId: string = created.subject.id;
    const path = `/v1/subjects/${subjectId}`;
    const property = 'schema:url';
    const url = (content: string) => ({ property: { id: property }, value: { type: 'value', content } });
    const proposal = await post(
      `${path}/candidates`,
      {
        statement: {
          ...url('https://catalogue.example.test/correction'),
          references: [{ parts: [url('https://catalogue.example.test/evidence')] }],
        },
      },
      201,
      false,
    );
    const candidate: string = proposal.candidate;
    await post(`${path}/candidates/${candidate}:accept`, { context: GLOBAL_CONTEXT, expected_head: null }, 200);

    const adopt = (expectedHead: number | null, selection: { candidate: string; rank: 'normal' | 'preferred' }[]) =>
      post(
        `${path}:adopt`,
        { context: GLOBAL_CONTEXT, property, mode: 'replace', expected_head: expectedHead, selection },
        200,
      );
    const evidence = (revision: number) => readAdoptedContributionEvidence(pool, { subjectId, revision });
    const first = await adopt(null, [{ candidate, rank: 'normal' }]);
    const selected = [{ sourceId: candidate, accountId: contributor }];
    expect(await evidence(first.revision)).toEqual(selected);

    const reranked = await adopt(first.adoption.head, [{ candidate, rank: 'preferred' }]);
    expect(await evidence(first.revision)).toEqual(selected);
    expect(await evidence(reranked.revision)).toEqual([]);

    const removed = await adopt(reranked.adoption.head, []);
    expect(await evidence(removed.revision)).toEqual([]);
    expect(await evidence(first.revision)).toEqual([]);
  } finally {
    await fixture.close();
  }
}, 180_000);
