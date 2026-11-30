import { expect, test } from 'bun:test';
import { readCheckInSubjectEvidence } from '../../src/incentive/check-in-evidence.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { readAdoptedContributionEvidence } from '../../src/semantic/adopted-contribution-evidence.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { accountErasureFixture } from '../semantic/support/account-erasure-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

test('Check-in evidence follows the exact scoped adoption and requires an independent adopter', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const accountId = author.actor.accountId;
    const editorId = system.actors.other.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT, accountId, ['statement:propose']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, editorId, ['context:create', 'context:accept', 'context:adopt']);

    async function post(path: string, body: unknown, status: number, other = true) {
      const response = await fixture.call('POST', path, body, { other });
      expect(response.status, JSON.stringify(response.value)).toBe(status);
      return response.value;
    }

    const { context } = await post('/v1/contexts', { labels: { en: 'Local contribution Check-in' } }, 201);
    const contextId: string = context.id;
    await installIdentityGrants(pool, contextId, editorId, ['context:read', 'context:adopt']);
    await installIdentityGrants(pool, contextId, accountId, ['context:read', 'context:adopt']);

    const { subject } = await post('/v1/subjects', { type: 'schema:Person', labels: { en: 'Check-in evidence' } }, 201);
    const subjectId: string = subject.id;
    const subjectPath = `/v1/subjects/${subjectId}`;
    const property = 'schema:url';
    const url = (content: string) => ({ property: { id: property }, value: { type: 'value', content } });
    const { candidate } = await post(
      `${subjectPath}/candidates`,
      {
        statement: {
          ...url('https://catalogue.example.test/correction'),
          references: [{ parts: [url('https://catalogue.example.test/evidence')] }],
        },
      },
      201,
      false,
    );
    const candidateId: string = candidate;
    await post(
      `${subjectPath}/candidates/${candidateId}:accept`,
      { context: GLOBAL_CONTEXT, expected_head: null },
      200,
    );

    const selection = [{ candidate: candidateId, rank: 'normal' as const }];
    const adopt = (context: string, expectedHead: number | null, choose = selection, other = true) =>
      post(
        `${subjectPath}:adopt`,
        { context, property, mode: 'replace', expected_head: expectedHead, selection: choose },
        200,
        other,
      );
    const global = await adopt(GLOBAL_CONTEXT, null);
    const local = await adopt(contextId, null);
    const discoveries = (contextId: string, recipient = accountId) =>
      readCheckInSubjectEvidence(pool, { accountId: recipient, contextId, subjectId });

    const globalProof = {
      subjectId,
      candidateId,
      adoptionRevision: global.revision,
      adoptedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
    };
    const localProof = {
      subjectId,
      candidateId,
      adoptionRevision: local.revision,
      adoptedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
    };
    expect(await discoveries(GLOBAL_CONTEXT)).toEqual([globalProof]);
    expect(await discoveries(contextId)).toEqual([localProof]);
    expect(await discoveries(contextId, editorId)).toEqual([]);
    expect(await discoveries(GLOBAL_CONTEXT, editorId)).toEqual([]);

    const removed = await adopt(contextId, local.adoption.head, []);
    expect(await discoveries(GLOBAL_CONTEXT)).toEqual([globalProof]);
    expect(await discoveries(contextId)).toEqual([]);
    const selfAdoption = await adopt(contextId, removed.adoption.head, selection, false);
    expect(
      (await discoveries(contextId)).some(({ adoptionRevision }) => adoptionRevision === selfAdoption.revision),
    ).toBe(false);
    expect(await readAdoptedContributionEvidence(pool, { subjectId, revision: global.revision })).toEqual([
      { sourceId: candidateId, accountId },
    ]);

    const { candidate: unsourced } = await post(
      `${subjectPath}/candidates`,
      { statement: url('https://catalogue.example.test/uncited') },
      201,
      false,
    );
    await post(`${subjectPath}/candidates/${unsourced}:accept`, { context: GLOBAL_CONTEXT, expected_head: null }, 200);
    const uncitedAdoption = await adopt(GLOBAL_CONTEXT, global.adoption.head, [
      { candidate: unsourced, rank: 'normal' },
    ]);
    expect(await discoveries(GLOBAL_CONTEXT)).toEqual([]);
    expect(await readAdoptedContributionEvidence(pool, { subjectId, revision: uncitedAdoption.revision })).toEqual([
      { sourceId: unsourced, accountId },
    ]);
  } finally {
    await fixture.close();
  }
}, 180_000);

test('Check-in rejects native delegated adoption after the acting human attribution is minimized', async () => {
  const fixture = await accountErasureFixture();
  try {
    const { pool } = fixture.db;
    const principal = await fixture.person();
    const author = await fixture.person();
    const editor = await fixture.person();
    await installIdentityGrants(pool, GLOBAL_CONTEXT, author.accountId, ['statement:propose']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, editor.accountId, [
      'subject:create',
      'context:accept',
      'context:adopt',
    ]);
    const delegatedEditor = await fixture.delegated(principal, editor);

    const created = await fixture.call(editor, 'POST', '/v1/subjects', {
      type: 'schema:Person',
      labels: { en: 'Delegated Check-in evidence' },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const subjectId: string = created.body.subject.id;
    const path = `/v1/subjects/${subjectId}`;
    const property = 'schema:url';
    const url = (content: string) => ({ property: { id: property }, value: { type: 'value', content } });
    const proposed = await fixture.call(author, 'POST', `${path}/candidates`, {
      statement: {
        ...url('https://catalogue.example.test/delegated-correction'),
        references: [{ parts: [url('https://catalogue.example.test/evidence')] }],
      },
    });
    expect(proposed.status, JSON.stringify(proposed.body)).toBe(201);
    const candidate: string = proposed.body.candidate;
    const accepted = await fixture.call(editor, 'POST', `${path}/candidates/${candidate}:accept`, {
      context: GLOBAL_CONTEXT,
      expected_head: null,
    });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const adopted = await fixture.call(delegatedEditor, 'POST', `${path}:adopt`, {
      context: GLOBAL_CONTEXT,
      property,
      mode: 'replace',
      expected_head: null,
      selection: [{ candidate, rank: 'normal' }],
    });
    expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
    const discover = () =>
      readCheckInSubjectEvidence(pool, { accountId: author.accountId, contextId: GLOBAL_CONTEXT, subjectId });
    expect(await discover()).toEqual([]);

    // Reproduce the acting-human write-basis redaction on this exact native command, retaining its native locator.
    const route = routeOf(subjectId)!;
    const minimized = await fixture.db.admin.query(
      `UPDATE editorial.write_basis basis SET requested_by = NULL
       FROM semantic.revision revision
       WHERE basis.partition_no = $1 AND basis.transaction_id = revision.recorded_transaction_id
         AND revision.route = $2 AND revision.subject_id = $3 AND revision.revision = $4
         AND split_part(basis.requested_by, ':', 4) = $5::text
         AND EXISTS (SELECT 1 FROM semantic.erasure_locator locator
           WHERE locator.partition_no = basis.partition_no AND locator.source_transaction_id = basis.transaction_id
             AND locator.store = 'write_basis' AND locator.role = 'acting-human' AND locator.account_id = $5::text::uuid)`,
      [partitionOf(route), route, subjectId, adopted.body.revision, principal.accountId],
    );
    expect(minimized.rowCount).toBe(1);
    expect(await discover()).toEqual([]);
    expect(await readAdoptedContributionEvidence(pool, { subjectId, revision: adopted.body.revision })).toEqual([
      { sourceId: candidate, accountId: author.accountId },
    ]);
  } finally {
    await fixture.close();
  }
}, 180_000);
