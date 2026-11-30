import { expect, test } from 'bun:test';
import { createDelegationCommands } from '../../src/access/delegation-commands.ts';
import { readCheckInSubjectEvidence } from '../../src/incentive/check-in-evidence.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { readAdoptedContributionEvidence } from '../../src/semantic/adopted-contribution-evidence.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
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
      {
        statement: {
          ...url('https://catalogue.example.test/uncited'),
          references: [{ parts: [{ property: { id: property }, value: { type: 'somevalue' } }] }],
        },
      },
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
  const fixture = await postPublicationFixture();
  try {
    const { author, pool, system } = fixture;
    const principalId = author.actor.accountId;
    const editorId = system.actors.other.actor.accountId;
    await installIdentityGrants(pool, GLOBAL_CONTEXT, principalId, ['statement:propose', 'context:adopt']);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, editorId, ['context:accept', 'context:adopt']);
    const delegations = createDelegationCommands({ pool, access: system.access, action: 'account:update' });
    const assignment = await delegations.create(
      { pool, deadline: Date.now() + 30_000, actor: author.actor },
      {
        principalId,
        assignedActorId: editorId,
        requestId: newId(routeOf(principalId)!),
        valid: '(,)',
        key: Bun.randomUUIDv7(),
      },
    );
    const delegatedEditor = await system.auth.issue({
      accountId: editorId,
      clientId: system.auth.ordinaryClient.id,
      scopes: system.auth.ordinaryScopes,
      requestedBy: assignment.value.requestedBy,
    });

    const created = await fixture.call(
      'POST',
      '/v1/subjects',
      { type: 'schema:Person', labels: { en: 'Delegated Check-in evidence' } },
      { other: true },
    );
    expect(created.status, JSON.stringify(created.value)).toBe(201);
    const subjectId: string = created.value.subject.id;
    const path = `/v1/subjects/${subjectId}`;
    const property = 'schema:url';
    const url = (content: string) => ({ property: { id: property }, value: { type: 'value', content } });
    const proposed = await fixture.call('POST', `${path}/candidates`, {
      statement: {
        ...url('https://catalogue.example.test/delegated-correction'),
        references: [{ parts: [url('https://catalogue.example.test/evidence')] }],
      },
    });
    expect(proposed.status, JSON.stringify(proposed.value)).toBe(201);
    const candidate: string = proposed.value.candidate;
    const accepted = await fixture.call(
      'POST',
      `${path}/candidates/${candidate}:accept`,
      { context: GLOBAL_CONTEXT, expected_head: null },
      { other: true },
    );
    expect(accepted.status, JSON.stringify(accepted.value)).toBe(200);
    const adopted = await system.kernel.handle(
      new Request(`https://content.test${path}:adopt`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${delegatedEditor.bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          context: GLOBAL_CONTEXT,
          property,
          mode: 'replace',
          expected_head: null,
          selection: [{ candidate, rank: 'normal' }],
        }),
      }),
    );
    const adoptedResult = (await adopted.json()) as { revision: number };
    expect(adopted.status, JSON.stringify(adoptedResult)).toBe(200);
    const discover = () =>
      readCheckInSubjectEvidence(pool, { accountId: principalId, contextId: GLOBAL_CONTEXT, subjectId });
    expect(await discover()).toEqual([]);

    // Reproduce the acting-human write-basis redaction on this exact native command, retaining its native locator.
    const route = routeOf(subjectId)!;
    const minimized = await pool.query(
      `UPDATE editorial.write_basis basis SET requested_by = NULL
       FROM semantic.revision revision
       WHERE basis.partition_no = $1 AND basis.transaction_id = revision.recorded_transaction_id
         AND revision.route = $2 AND revision.subject_id = $3 AND revision.revision = $4
         AND split_part(basis.requested_by, ':', 4) = $5::text
         AND EXISTS (SELECT 1 FROM semantic.erasure_locator locator
           WHERE locator.partition_no = basis.partition_no AND locator.source_transaction_id = basis.transaction_id
             AND locator.store = 'write_basis' AND locator.role = 'acting-human' AND locator.account_id = $5::text::uuid)`,
      [partitionOf(route), route, subjectId, adoptedResult.revision, principalId],
    );
    expect(minimized.rowCount).toBe(1);
    expect(await discover()).toEqual([]);
    expect(await readAdoptedContributionEvidence(pool, { subjectId, revision: adoptedResult.revision })).toEqual([
      { sourceId: candidate, accountId: principalId },
    ]);
  } finally {
    await fixture.close();
  }
}, 180_000);
