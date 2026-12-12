import { expect, test } from 'bun:test';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import { randomUUID } from 'node:crypto';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import {
  admitted,
  awaitPublished,
  personalSnapshot,
  quotedKey,
  savePersonalOriginal,
  withIdentityHttp,
} from './support/identity-operations-http.ts';

test(
  'merge admission through durable canonical readback completes proposal, acceptance, adoption and independent public readback',
  () =>
    withIdentityHttp(async (d) => {
      await installIdentityEpochBootstrap(d.fixtures.pool);
      await d.grant('editor', ['subject:batch_write'], d.globalContext);
      const opened = await d.fixtures.send(
        d.fixtures.governor,
        'POST',
        '/v1/platform/exposure/subject_identity:open',
        undefined,
        { 'Idempotency-Key': quotedKey() },
      );
      expect(opened.status).toBe(200);
      const routeKey = Buffer.from(d.fixtures.runtime.routeKey, 'base64url');
      const number = `${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
      const bangumi = { source: 'bangumi_cross_media' as const, externalId: `person:${number}` };
      const home = partitionOf(tupleRoute(routeKey, bangumi.source, bangumi.externalId));
      let vndbId = '';
      for (let index = 1; index <= 100_000; index++) {
        const externalId = `s${number}${index}`;
        if (partitionOf(tupleRoute(routeKey, 'vndb_cross_media', externalId)) === home) {
          vndbId = externalId;
          break;
        }
      }
      expect(vndbId).not.toBe('');
      const claims = [
        { source: bangumi.source, externalId: bangumi.externalId, property: 'wdt:P6298' as const, value: number },
        { source: 'vndb_cross_media' as const, externalId: vndbId, property: 'wdt:P3180' as const, value: vndbId },
      ];
      const tuple = (claim: (typeof claims)[number]) => ({
        source: claim.source,
        external_id: claim.externalId,
        record_revision: '1',
        digest: 'c'.repeat(64),
        converter_revision: 'review@1',
        field_group: 'facts',
      });
      const created = await d.request(
        'editor',
        'POST',
        '/v1/subjects:batchWrite',
        {
          commands: claims.map((claim) => ({
            op: 'create',
            key: randomUUID(),
            source: tuple(claim),
            subject: {
              type: 'schema:Person',
              labels: { en: `Journey ${claim.source}` },
            },
          })),
        },
        { 'Idempotency-Key': quotedKey() },
      );
      expect(created.status, JSON.stringify(created.body)).toBe(200);
      expect((created.body.results as { status: number }[]).map((row) => row.status)).toEqual([201, 201]);
      const subjects = (created.body.results as { value: { id: string } }[]).map((row) => row.value.id) as [
        string,
        string,
      ];
      const proposals = await d.request(
        'editor',
        'POST',
        '/v1/subjects:batchWrite',
        {
          commands: claims.map((claim, index) => ({
            op: 'propose',
            key: randomUUID(),
            source: tuple(claim),
            subject: subjects[index],
            statement: {
              property: { id: claim.property },
              value: { type: 'value', content: claim.value },
              references: [
                {
                  parts: [
                    { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://www.aozora.gr.jp/' } },
                  ],
                },
              ],
            },
          })),
        },
        { 'Idempotency-Key': quotedKey() },
      );
      expect(proposals.status).toBe(200);
      const results = proposals.body.results as { status: number; value: { candidate: string } }[];
      expect(results.map((row) => row.status)).toEqual([201, 201]);
      for (const [index, claim] of claims.entries()) {
        const candidate = results[index]!.value.candidate;
        const path = '/v1/subjects/' + subjects[index]!;
        const accepted = await d.request(
          'acceptor',
          'POST',
          path + '/candidates/' + candidate + ':accept',
          { context: GLOBAL_CONTEXT, expected_head: null },
          { 'Idempotency-Key': quotedKey() },
        );
        expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
        const adopted = await d.request(
          'acceptor',
          'POST',
          path + ':adopt',
          {
            context: GLOBAL_CONTEXT,
            property: claim.property,
            mode: 'replace',
            selection: [{ candidate, rank: 'normal' }],
            expected_head: null,
          },
          { 'Idempotency-Key': quotedKey() },
        );
        expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      }
      const proposal = await d.request(
        'editor',
        'POST',
        `/v1/subjects/${subjects[0]}/candidates`,
        {
          statement: {
            property: { id: 'schema:url' },
            value: { type: 'value', content: 'https://www.aozora.gr.jp/' },
            references: [
              {
                parts: [
                  { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://www.aozora.gr.jp/' } },
                ],
              },
            ],
          },
        },
        { 'Idempotency-Key': quotedKey() },
      );
      expect(proposal.status, JSON.stringify(proposal.body)).toBe(201);
      const accepted = await d.request(
        'acceptor',
        'POST',
        `/v1/subjects/${subjects[0]}/candidates/${proposal.body.candidate}:accept`,
        { context: GLOBAL_CONTEXT, expected_head: null },
        { 'Idempotency-Key': quotedKey() },
      );
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
      const adopted = await d.request(
        'acceptor',
        'POST',
        `/v1/subjects/${subjects[0]}:adopt`,
        {
          context: GLOBAL_CONTEXT,
          property: 'schema:url',
          mode: 'replace',
          selection: [{ candidate: proposal.body.candidate, rank: 'preferred' }],
          expected_head: null,
        },
        { 'Idempotency-Key': quotedKey() },
      );
      expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
      const reads = await Promise.all(
        subjects.map((id, index) =>
          d.request(
            'acceptor',
            'GET',
            `/v1/subjects/${id}?${new URLSearchParams({
              reviewIdentitySource: claims[index]!.source,
              reviewIdentityExternalId: claims[index]!.externalId,
              includeViewerActions: 'true',
            })}`,
          ),
        ),
      );
      expect(reads.map((read) => read.status)).toEqual([200, 200]);
      const endpoints = reads.map(
        (read) => (read.body as { reviewedIdentity: { claimTransactionId: string } }).reviewedIdentity,
      );
      expect(endpoints.every((endpoint) => endpoint.claimTransactionId)).toBe(true);
      const stored = await savePersonalOriginal(d, subjects[1]!, 'schema:Person');
      const key = quotedKey();
      const first = await d.request(
        'acceptor',
        'POST',
        '/v1/subjects:merge',
        { subjects, expectedIdentity: { endpoints } },
        { 'Idempotency-Key': key },
      );
      const operation = admitted(first);
      expect(
        admitted(
          await d.request(
            'acceptor',
            'POST',
            '/v1/subjects:merge',
            { subjects, expectedIdentity: { endpoints } },
            { 'Idempotency-Key': key },
          ),
        ),
      ).toEqual(operation);
      const poll = await d.request('acceptor', 'GET', operation.location);
      expect(poll.status).toBe(200);
      expect(poll.body).toEqual({ operation: { id: operation.id, done: false } });
      expect((await d.request('anonymous', 'GET', operation.location)).status).toBe(401);
      expect((await d.request('editor', 'GET', operation.location)).status).toBe(404);
      await awaitPublished(d, operation.id);
      const redirected = [...subjects].sort()[1]!;
      const hop = await d.request('anonymous', 'GET', `/v1/subjects/${redirected}`);
      expect(hop.status).toBe(308);
      const redirect = (hop.body as { redirect: { from: string; to: string } }).redirect;
      expect(redirect.from).toBe(redirected);
      const survivor = redirect.to;
      expect(subjects.includes(survivor)).toBe(true);
      expect(routeOf(survivor)).not.toBeNull();
      const publicRead = await d.request('anonymous', 'GET', `/v1/subjects/${survivor}`);
      expect(publicRead.status).toBe(200);
      const published = (publicRead.body as { subject: { id: string; type: string } }).subject;
      expect(published.id).toBe(survivor);
      expect(published.type).toBe('schema:Person');
      expect((await d.request('editor', 'GET', `/v1/subjects/${survivor}`)).status).toBe(200);
      expect(await personalSnapshot(d)).toEqual(stored);
    }),
  180_000,
);
