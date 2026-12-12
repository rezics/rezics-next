import { expect } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { adoptCharacter, citation, createCharacterAndCredit } from './linked-reading-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export const correction = {
  property: 'schema:url',
  value: 'https://example.org/tide-archive/navigator',
  reference: 'https://example.org/updated-credits',
  attribution: 'Tide archive volunteer editors',
};
type Selection = { id: string };
type Character = { subject: { id: string; statements: Record<string, Selection[]>; sourceRecords: unknown[] } };

/** Keep command acknowledgement, public readback and the browser's next visit on separate clocks. */
export async function createCorrection(stack: NativeWebStack) {
  const base = await createCharacterAndCredit(stack);
  const { id } = base.character;
  const { property, value, reference, attribution } = correction;
  const initial = (base.original.statements[property] as Selection[])[0]!.id;
  const root = '/v1/subjects/' + id;
  const actor = 'writer';
  const steward = 'archivist';
  const source = {
    source: 'registered_catalogue',
    external_id: randomUUID(),
    record_revision: 'tide-edition-2',
    converter_revision: 'tide-import-1',
    field_group: 'facts',
    digest: createHash('sha256').update(value).digest('hex'),
  };
  async function call<T = unknown>(
    step: string,
    path: string,
    status: number,
    persona?: string,
    body?: object,
  ): Promise<T> {
    const credential = persona === steward ? await stack.authPersona(steward, ['source_fence:takedown']) : undefined;
    const start = performance.now();
    let actual = 0;
    try {
      const response = await stack.kernel(
        path,
        body
          ? {
              method: 'POST',
              headers: {
                'content-type': 'application/json',
                'idempotency-key': JSON.stringify(randomUUID()),
                ...(credential && { authorization: credential.authorization }),
              },
              body: JSON.stringify(body),
            }
          : {},
        credential ? undefined : persona,
      );
      actual = response.status;
      const result = await response.text();
      if (actual !== status) throw new Error(step + ' returned HTTP ' + actual);
      return (result ? JSON.parse(result) : {}) as T;
    } finally {
      console.info('correction-request', JSON.stringify({ step, actual, status, ms: performance.now() - start }));
    }
  }
  const grant = async (persona: string, actions: string[]) => {
    const { accountId } = await stack.authPersona(persona);
    await call('grant', '/v1/grants', 201, 'governor', {
      resource: { route: 0, id: GLOBAL_CONTEXT },
      subject: { kind: 'account', id: accountId },
      actions,
      valid: '(,)',
    });
  };
  const accept = async (context: string, candidate: string) =>
    call('accept', root + '/candidates/' + candidate + ':accept', 200, 'editor', { context, expected_head: null });
  async function select(context: string, candidate: string) {
    const query = new URLSearchParams({ context, property });
    const list = await call<{ adoption: { head: number } | null }>(
      'candidates',
      root + '/candidates?' + query,
      200,
      'editor',
    );
    await call('select', root + ':adopt', 200, 'editor', {
      context,
      property,
      mode: 'replace',
      selection: [{ candidate, rank: 'preferred' }],
      expected_head: list.adoption?.head ?? null,
    });
  }
  async function check(context: string, expected: string | undefined, hidden = false) {
    const result = await call<Character>('selected', root + '?context=' + context, 200);
    expect(result.subject.id).toBe(id);
    const chosen = result.subject.statements[property] ?? [];
    expect(chosen.map((item) => item.id)).toEqual(expected ? [expected] : []);
    if (hidden) {
      const publicBody = JSON.stringify(result);
      for (const removed of [value, reference, attribution]) expect(publicBody.includes(removed)).toBe(false);
    }
    if (expected && expected !== initial) expect(JSON.stringify(result.subject.sourceRecords)).toContain(attribution);
    if (expected) {
      expect(JSON.stringify(chosen)).toContain(expected === initial ? citation : reference);
    }
  }
  const inherited = await adoptCharacter(stack, base, 'Tide archive readers');
  const local = await adoptCharacter(stack, base, 'Tide archive notes', true);
  expect(local.contextId).not.toBe(GLOBAL_CONTEXT);
  await accept(local.contextId, initial);
  await select(local.contextId, initial);
  await grant(actor, ['statement:propose', 'subject:batch_write']);
  await grant(steward, ['source_fence:takedown']);
  await call('attribute', '/v1/source-records:setMetadata', 201, actor, {
    source: source.source,
    external_id: source.external_id,
    metadata: { name: 'Tide archive', url: 'https://example.org/tide-metadata', attribution },
    expected_metadata_revision: null,
  });
  const proposed = await call<{ results: { status: number; value: { candidate: string; revision: number } }[] }>(
    'propose',
    '/v1/subjects:batchWrite',
    200,
    actor,
    {
      commands: [
        {
          op: 'propose',
          key: randomUUID(),
          source,
          subject: id,
          statement: {
            property: { id: property },
            value: { type: 'value', content: value },
            references: [{ parts: [{ property: { id: property }, value: { type: 'value', content: reference } }] }],
          },
        },
      ],
    },
  );
  expect(proposed.results).toMatchObject([{ status: 201 }]);
  const { candidate, revision } = proposed.results[0]!.value;
  const revisionPath = root + '/revisions/' + revision;
  await check(GLOBAL_CONTEXT, initial);
  const proposal = await call('proposal-reading', revisionPath, 200, actor);
  expect(proposal).toMatchObject({ revision: { revision }, change: { candidate, reading: { selected: false, decision: null } } });
  await accept(GLOBAL_CONTEXT, candidate);
  await check(GLOBAL_CONTEXT, initial);
  await check(local.contextId, initial);
  return {
    character: base.character,
    inherited,
    local,
    initial,
    candidate,
    revision,
    async publish() {
      await stack.authPersona('editor', 'renew');
      await select(GLOBAL_CONTEXT, candidate);
      const published = performance.now();
      await check(GLOBAL_CONTEXT, candidate);
      await check(local.contextId, initial);
      const detail = await call('current-reading', revisionPath, 200);
      expect(detail).toMatchObject({ revision: { revision }, change: { candidate, reading: { selected: true } } });
      return published;
    },
    async withdraw() {
      await call('takedown', '/v1/sourceFences:takedown', 200, steward, {
        source: source.source,
        externalId: source.external_id,
        fieldGroup: source.field_group,
        reason: 'Withdraw the revised Tide catalogue evidence',
      });
      const withdrawn = performance.now();
      await check(GLOBAL_CONTEXT, undefined, true);
      await check(local.contextId, initial, true);
      const detail = await call('withdrawn-reading', revisionPath, 404);
      for (const removed of [value, reference, attribution]) expect(JSON.stringify(detail).includes(removed)).toBe(false);
      const { realms } = await call<{ realms: { id: string }[] }>('associations', root + '/community-realms', 200);
      expect(realms.map((realm) => realm.id).sort()).toEqual([inherited.realmId, local.realmId].sort());
      return withdrawn;
    },
  };
}
