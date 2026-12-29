import { expect, test } from 'bun:test';
import { canReadVideoScope, canReadVideoTarget, readVideoTarget } from '../../src/content/video/authority.ts';
import { GLOBAL_CONTEXT as context } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeOperator } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('removing one gallery statement leaves the work, a second placement and its cited destination readable', async () => {
  const native = await postPublicationFixture();
  try {
    const { pool, system, realm } = native;
    const deps = { pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() };
    const guest = { kind: 'anonymous' } as const;
    const deadline = () => Date.now() + 15_000;
    const accountId = system.actors.other.actor.accountId;
    await grantAccountActions(system.kernel, nativeOperator(system), { id: context, route: 0 }, accountId, [
      'moderation:hide',
    ]);
    const part = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
    const url = 'https://example.org/watch/harbour';
    const { subject: work } = await native.command('/v1/subjects', {
      type: 'rezics:VideoWork',
      labels: { en: 'Harbour trailer' },
      statements: {
        'rezics:watchUrl': [
          {
            ...part('rezics:watchUrl', url),
            references: [{ parts: [part('schema:url', 'https://example.org/releases/harbour')] }],
          },
        ],
      },
    });
    const placement = async (title: string, purpose: string) => {
      const { subject } = await native.command('/v1/subjects', {
        type: 'schema:VideoGame',
        labels: { en: title },
        statements: {
          'rezics:galleryVideo': [
            {
              ...part('rezics:galleryVideo', work.id),
              qualifiers: [part('rezics:galleryVideoPurpose', purpose)],
            },
          ],
        },
      });
      return { subjectId: subject.id, statementId: subject.statements['rezics:galleryVideo'][0].id };
    };
    const first = await placement('Harbour', 'trailer');
    const second = await placement('Harbour collection', 'promo');
    const target = { subjectId: work.id, context, audience: 'public' } as const;
    const select = (occurrence: typeof first) => readVideoTarget(deps, guest, { ...target, occurrence }, deadline());
    expect(await select(first)).toEqual({
      type: 'rezics:VideoWork',
      purpose: 'trailer',
      watch: [{ statementId: work.statements['rezics:watchUrl'][0].id, url }],
    });
    expect(await select({ ...first, subjectId: second.subjectId })).toBeNull();
    expect(await canReadVideoTarget(deps, guest, { ...target, subjectId: first.subjectId }, deadline())).toBe(false);
    const moderator = await native.authenticate('other', deadline());
    const scope = { context, realmId: realm.realmId } as const;
    expect(await canReadVideoScope(deps, moderator, { ...scope, audience: 'public' }, deadline())).toBe(true);
    expect(await canReadVideoScope(deps, moderator, { ...scope, audience: 'members' }, deadline())).toBe(false);
    const hidden = await native.call(
      'POST',
      `/v1/subjects/${first.subjectId}/candidates/${first.statementId}:hide`,
      { reason: 'Withdraw this trailer from the game gallery' },
      { other: true },
    );
    expect(hidden.status).toBe(200);
    expect(await select(first)).toBeNull();
    expect(await canReadVideoTarget(deps, moderator, { ...target, occurrence: first }, deadline())).toBe(false);
    expect(await select(second)).toMatchObject({ purpose: 'promo' });
    expect(await canReadVideoTarget(deps, guest, target, deadline())).toBe(true);
  } finally {
    await native.close();
  }
}, 180_000);
