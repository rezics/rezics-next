import { expect, test } from 'bun:test';
import { PLATFORM_RESOURCE } from '../../src/access/governance-reach.ts';
import { recordAchievementEvidence } from '../../src/achievement/award.ts';
import {
  ACHIEVEMENT_PAGE_SIZE,
  type AchievementDefinition,
  type AchievementSource,
} from '../../src/achievement/contract.ts';
import { createAchievementDraft, publishAchievementDefinition } from '../../src/achievement/definitions.ts';
import {
  createNativeContentSystemWithWriteRateOverrides,
  nativeGrantor,
  nativeOperator,
} from '../content/support/native-system.ts';
import type { ContentCredential } from '../content/support/system.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const memberPath = '/v1/achievements';
const operatorPath = '/v1/platform/achievements';
const trialGrant = 'gate:achievements';
const visible: AchievementDefinition = {
  key: 'cross-source',
  version: 1,
  title: 'Community and catalogue',
  description: 'Publish two posts and get a catalogue correction adopted.',
  hidden: false,
  profileEligible: true,
  inboxEligible: true,
  approvedPosts: 2,
  adoptedCorrections: 1,
};
const hidden: AchievementDefinition = {
  ...visible,
  key: 'hidden-first',
  title: 'Hidden recognition',
  description: 'A private surprise.',
  hidden: true,
  profileEligible: false,
  inboxEligible: false,
  approvedPosts: 1,
  adoptedCorrections: 0,
};

test('native Achievement routes require exact trial and operator authority and preserve private correction history', async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated Kernel template');
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl },
    JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
  );
  try {
    const { pool } = system.database;
    const member = system.actors.author;
    const viewer = system.actors.other;
    const ungranted = system.actors.moderator;
    const operator = nativeOperator(system);
    const accountId = member.actor.accountId;
    const profilePath = `${memberPath}/profile/${accountId}`;
    const noticesPath = `${memberPath}/notices`;

    async function request<T = unknown>(
      path: string,
      actor: ContentCredential | null,
      status: number,
      input?: unknown,
    ) {
      const response = await system.kernel.handle(
        new Request(`https://content.test${path}`, {
          method: input === undefined ? 'GET' : 'POST',
          ...(input === undefined ? {} : { body: JSON.stringify(input) }),
          headers: {
            ...(actor === null ? {} : { authorization: `Bearer ${actor.bearer}` }),
            ...(input === undefined ? {} : { 'content-type': 'application/json' }),
          },
        }),
      );
      const raw = await response.text();
      expect(response.status, raw).toBe(status);
      expect(response.headers.get('cache-control'), path).toBe('private, no-store');
      return JSON.parse(raw) as T;
    }
    const grant = (actor: ContentCredential, action = trialGrant) =>
      installIdentityGrants(pool, PLATFORM_RESOURCE.id, actor.actor.accountId, [action]);
    const operated = async (action: string, input: unknown) =>
      expect(await request(`${operatorPath}/${action}`, operator, 200, input)).toEqual({ ok: true });

    await grant(viewer, 'gate:any');
    for (const denied of [null, ungranted, viewer, operator]) {
      expect(await request(memberPath, denied, 403)).toMatchObject({ code: 'platform_closed' });
    }
    await grant(member);
    await grant(viewer);
    await grant(operator);
    expect(await request(operatorPath, operator, 200)).toEqual({ rows: [], next: null });

    const visibleVersion = { key: visible.key, version: visible.version };
    const hiddenVersion = { key: hidden.key, version: hidden.version };
    const sample = { ...visibleVersion, accountId };
    await operated('draft', visible);
    await operated('draft', hidden);
    expect(await request(`${operatorPath}/preview`, member, 403, sample)).toMatchObject({ code: 'forbidden' });
    expect(await request(`${operatorPath}/preview`, operator, 200, sample)).toEqual([
      { source: 'approved-post', count: 0, required: 2 },
      { source: 'adopted-catalogue-correction', count: 0, required: 1 },
    ]);
    expect(await request(memberPath, member, 200)).toEqual({ rows: [], next: null });
    await operated('publish', visibleVersion);
    await operated('publish', hiddenVersion);
    expect(await request(memberPath, member, 200)).toMatchObject({
      rows: [{ key: visible.key, state: 'in-progress' }],
    });

    // Synthetic trusted evidence isolates trial HTTP, member disclosure and
    // operator behavior. The real Content relay is covered by post-replay.test.ts.
    async function evidence(source: AchievementSource, recipient = accountId) {
      const fact = {
        accountId: recipient,
        source,
        sourceId: crypto.randomUUID(),
        eventId: crypto.randomUUID(),
        occurredAt: new Date().toISOString(),
        profileSafe: true,
      };
      return { reference: fact.sourceId, ...(await recordAchievementEvidence(pool, fact)) };
    }
    const first = await evidence('approved-post');
    const adopted = await evidence('adopted-catalogue-correction');
    expect(first.unlocks).toEqual([hiddenVersion]);
    expect(adopted.unlocks).toEqual([]);
    expect(await request(`${operatorPath}/preview`, operator, 200, sample)).toEqual([
      { source: 'approved-post', count: 1, required: 2 },
      { source: 'adopted-catalogue-correction', count: 1, required: 1 },
    ]);
    const second = await evidence('approved-post');
    expect(second.unlocks).toEqual([visibleVersion]);
    const awarded = await request(memberPath, member, 200);
    expect(awarded).toMatchObject({
      rows: [
        {
          key: visible.key,
          state: 'earned',
          canShowProfile: true,
          canShowInbox: true,
          evidence: expect.arrayContaining([
            expect.objectContaining({ source: 'approved-post', reference: first.reference }),
            expect.objectContaining({ source: 'adopted-catalogue-correction', reference: adopted.reference }),
            expect.objectContaining({ source: 'approved-post', reference: second.reference }),
          ]),
          corrections: [],
        },
        { key: hidden.key, state: 'earned', canShowProfile: false, canShowInbox: false },
      ],
    });
    const original = (awarded as { rows: Array<{ earnedAt: string; evidence: unknown }> }).rows[0]!;
    const visibleBadge = {
      key: visible.key,
      title: visible.title,
      description: visible.description,
      earnedAt: original.earnedAt,
    };
    const viewerPage = await request(memberPath, viewer, 200);
    expect(viewerPage).toMatchObject({
      rows: [{ key: visible.key, state: 'in-progress' }],
    });
    expect(JSON.stringify(viewerPage)).not.toContain(first.reference);
    expect(await request(profilePath, viewer, 200)).toEqual([]);
    expect(await request(noticesPath, member, 200)).toEqual([]);
    const show = { key: visible.key, profile: true, inbox: true };
    expect(await request(`${memberPath}/visibility`, viewer, 400, { ...show, accountId })).toMatchObject({
      code: 'invalid_request',
    });
    expect(await request(`${memberPath}/visibility`, member, 409, { ...show, key: hidden.key })).toMatchObject({
      code: 'conflict',
    });
    expect(await request(`${memberPath}/visibility`, member, 200, show)).toEqual({ ok: true });
    expect(await request(profilePath, viewer, 200)).toEqual([visibleBadge]);
    const notices = await request<{ version: number; proofId: string }[]>(noticesPath, member, 200);
    const { proofId } = notices[0]!;
    expect(proofId).toMatch(/^[0-9a-f]{64}$/);
    const visibleNotice = { ...visibleBadge, id: visible.key, version: visible.version, proofId };
    expect(notices).toEqual([visibleNotice]);
    expect(await request(noticesPath, viewer, 200)).toEqual([]);
    expect(await request(profilePath, ungranted, 403)).toMatchObject({ code: 'platform_closed' });

    const noticeProof = (version: string | number, pin = proofId) =>
      `${noticesPath}/${visible.key}/proof?${new URLSearchParams({ version: String(version), proofId: pin })}`;
    const proofPath = noticeProof(visible.version);
    const expectedProof = { ...visibleBadge, version: visible.version, evidence: original.evidence };
    expect(await request(proofPath, member, 200)).toEqual(expectedProof);
    expect(await request(noticeProof('01'), member, 400)).toMatchObject({ code: 'invalid_request' });
    expect(await request(noticeProof(visible.version, 'bad-pin'), member, 400)).toMatchObject({
      code: 'invalid_request',
    });

    // A second participant earns and selects the same version using independent evidence.
    const operatorAccount = operator.actor.accountId;
    const peerFirst = await evidence('approved-post', operatorAccount);
    const peerCorrection = await evidence('adopted-catalogue-correction', operatorAccount);
    const peerSecond = await evidence('approved-post', operatorAccount);
    expect(peerSecond.unlocks).toEqual([visibleVersion]);
    expect(await request(`${memberPath}/visibility`, operator, 200, show)).toEqual({ ok: true });
    const [peerNotice] = await request<{ version: number; proofId: string }[]>(noticesPath, operator, 200);
    expect(peerNotice?.version).toBe(visible.version);
    expect(peerNotice?.proofId).not.toBe(proofId);
    expect(await request(noticeProof(visible.version, peerNotice!.proofId), operator, 200)).toMatchObject({
      evidence: expect.arrayContaining(
        [peerFirst, peerCorrection, peerSecond].map(({ reference }) => expect.objectContaining({ reference })),
      ),
    });
    expect(await request(proofPath, operator, 404)).toMatchObject({ code: 'not_found' });

    // Withdrawing Inbox consent leaves the private member history available.
    expect(await request(`${memberPath}/visibility`, member, 200, { ...show, inbox: false })).toEqual({ ok: true });
    expect(await request(noticesPath, member, 200)).toEqual([]);
    expect(await request(proofPath, member, 404)).toMatchObject({ code: 'not_found' });
    expect(await request(memberPath, member, 200)).toMatchObject({
      rows: [
        expect.objectContaining({ ...visibleVersion, state: 'earned', evidence: original.evidence }),
        expect.anything(),
      ],
    });
    expect(await request(`${memberPath}/visibility`, member, 200, show)).toEqual({ ok: true });

    await operated('retire', visibleVersion);
    expect(await request(operatorPath, operator, 200)).toMatchObject({
      rows: [
        { ...visibleVersion, state: 'retired' },
        { ...hiddenVersion, state: 'published' },
      ],
    });

    // A read-only operator compares the retired version and a private draft using the exact trial grant.
    const nextVersion: AchievementDefinition = {
      ...visible,
      version: 2,
      title: 'Private catalogue work',
      description: 'Publish one post and get two catalogue corrections adopted.',
      hidden: true,
      profileEligible: false,
      inboxEligible: false,
      approvedPosts: 1,
      adoptedCorrections: 2,
    };
    await operated('draft', nextVersion);
    const compare = (key: string, fromVersion: number, toVersion: number) =>
      `${operatorPath}/compare?${new URLSearchParams({
        key,
        fromVersion: String(fromVersion),
        toVersion: String(toVersion),
      })}`;
    const comparison = compare(visible.key, 1, 2);
    const reader = await system.auth.issue({
      accountId: ungranted.actor.accountId,
      clientId: system.auth.ordinaryClient.id,
      scopes: ['exposure:manage_read'],
    });
    await grant(reader, 'exposure:manage_read');
    expect(await request(comparison, reader, 403)).toMatchObject({ code: 'platform_closed' });
    await grant(reader);
    expect(await request(comparison, member, 403)).toMatchObject({ code: 'forbidden' });
    expect(await request(comparison, reader, 200)).toEqual({
      from: { ...visible, state: 'retired' },
      to: { ...nextVersion, state: 'draft' },
    });
    expect(await request(compare(visible.key, 2, 1), reader, 200)).toEqual({
      from: { ...nextVersion, state: 'draft' },
      to: { ...visible, state: 'retired' },
    });
    expect(await request(compare(hidden.key, 1, 2), reader, 404)).toMatchObject({ code: 'not_found' });
    expect(await request(compare(visible.key, 1, 1), reader, 400)).toMatchObject({ code: 'invalid_request' });
    expect(await request(compare(visible.key, 1, 0), reader, 400)).toMatchObject({ code: 'invalid_request' });
    expect(await request(`${comparison}&accountId=${accountId}`, reader, 400)).toMatchObject({
      code: 'invalid_request',
    });

    // Checking an account's qualifying evidence still requires the preview authority.
    const draftSample = { key: nextVersion.key, version: nextVersion.version, accountId };
    expect(await request(`${operatorPath}/preview`, reader, 403, draftSample)).toMatchObject({
      code: 'platform_closed',
    });
    expect(await request(`${operatorPath}/preview`, operator, 200, draftSample)).toEqual([
      { source: 'approved-post', count: 1, required: 1 },
      { source: 'adopted-catalogue-correction', count: 1, required: 2 },
    ]);

    expect(await request(memberPath, viewer, 200)).toEqual({ rows: [], next: null });
    expect(await request(profilePath, viewer, 200)).toEqual([visibleBadge]);
    const revoke = {
      key: visible.key,
      accountId,
      status: 'revoked',
      reason: 'The source qualification is under review.',
      idempotencyKey: crypto.randomUUID(),
    };
    await operated('correct', revoke);
    await operated('correct', revoke);
    expect(
      await request(`${operatorPath}/correct`, operator, 409, { ...revoke, reason: 'Changed request' }),
    ).toMatchObject({ code: 'conflict' });
    expect(await request(profilePath, viewer, 200)).toEqual([]);
    expect(await request(noticesPath, member, 200)).toEqual([]);
    expect(await request(proofPath, member, 404)).toMatchObject({ code: 'not_found' });
    expect(await request(memberPath, member, 200)).toMatchObject({
      rows: [
        {
          key: visible.key,
          state: 'revoked',
          earnedAt: original.earnedAt,
          evidence: original.evidence,
          corrections: [{ status: 'revoked', reason: revoke.reason }],
        },
        { key: hidden.key, state: 'earned' },
      ],
    });
    const restore = {
      ...revoke,
      status: 'restored',
      reason: 'Review confirmed the original qualifications.',
      idempotencyKey: crypto.randomUUID(),
    };
    await operated('correct', restore);
    expect(await request(memberPath, member, 200)).toMatchObject({
      rows: [
        {
          key: visible.key,
          state: 'earned',
          earnedAt: original.earnedAt,
          evidence: original.evidence,
          profile: false,
          inbox: false,
          corrections: [
            { status: 'restored', reason: restore.reason },
            { status: 'revoked', reason: revoke.reason },
          ],
        },
        { key: hidden.key, state: 'earned' },
      ],
    });
    expect(await request(profilePath, viewer, 200)).toEqual([]);
    expect(await request(noticesPath, member, 200)).toEqual([]);
    expect(await request(proofPath, member, 404)).toMatchObject({ code: 'not_found' });
    expect(await request(`${memberPath}/visibility`, member, 200, show)).toEqual({ ok: true });
    expect(await request(profilePath, viewer, 200)).toEqual([visibleBadge]);
    expect(await request(noticesPath, member, 200)).toEqual([visibleNotice]);

    await operated('retire', hiddenVersion);
    const undated = { ...visible, key: 'leap-day', title: 'Leap day', approvedPosts: 1 };
    const activeWindow = { startsOn: '2024-02-29', endsOn: '2024-02-29' };
    const windowPin = { key: undated.key, version: 2 };
    const dated = { ...undated, ...windowPin, activeWindow };
    expect(
      await request(`${operatorPath}/draft`, operator, 400, {
        ...dated,
        activeWindow: { startsOn: '2023-02-29', endsOn: '2023-02-29' },
      }),
    ).toMatchObject({ code: 'invalid_request' });
    await operated('draft', undated);
    await operated('publish', { key: undated.key, version: undated.version });
    await operated('draft', dated);
    await operated('draft', dated);
    expect(
      await request(`${operatorPath}/draft`, operator, 409, {
        ...dated,
        activeWindow: { ...activeWindow, endsOn: '2024-03-01' },
      }),
    ).toMatchObject({ code: 'conflict' });
    await operated('publish', windowPin);
    expect(await request(compare(dated.key, 1, 2), reader, 200)).toEqual({
      from: { ...undated, state: 'retired' },
      to: { ...dated, state: 'published' },
    });
    expect(await request(operatorPath, operator, 200)).toMatchObject({
      rows: expect.arrayContaining([{ ...dated, state: 'published' }]),
    });

    const dateAccount = viewer.actor.accountId;
    const windowPreview = { ...windowPin, accountId: dateAccount };
    const fact = (source: AchievementSource, occurredAt: string) => ({
      accountId: dateAccount,
      source,
      sourceId: crypto.randomUUID(),
      eventId: crypto.randomUUID(),
      occurredAt,
      profileSafe: true,
    });
    const beforeStart = fact('approved-post', '2024-02-29T00:59:59.999999+01:00');
    const afterEnd = fact('adopted-catalogue-correction', '2024-03-01T00:00:00Z');
    for (const outside of [beforeStart, afterEnd]) {
      const result = await recordAchievementEvidence(pool, outside);
      expect(result.receipt?.sourceId).toBe(outside.sourceId);
      expect(result.unlocks).toEqual([]);
    }
    const emptyRequirements = [
      { source: 'approved-post', count: 0, required: 1 },
      { source: 'adopted-catalogue-correction', count: 0, required: 1 },
    ];
    expect(await request(`${operatorPath}/preview`, operator, 200, windowPreview)).toEqual(emptyRequirements);
    expect(await request(memberPath, viewer, 200)).toMatchObject({
      rows: [{ ...windowPin, activeWindow, state: 'in-progress', requirements: emptyRequirements }],
    });
    const atStart = fact('approved-post', '2024-02-29T01:00:00+01:00');
    const atEnd = fact('adopted-catalogue-correction', '2024-02-29T23:59:59.999999Z');
    expect((await recordAchievementEvidence(pool, atStart)).unlocks).toEqual([]);
    const result = await recordAchievementEvidence(pool, atEnd);
    expect(result.unlocks).toEqual([windowPin]);
    await operated('retire', windowPin);
    expect(await recordAchievementEvidence(pool, atEnd)).toEqual(result);
    expect(await request(memberPath, viewer, 200)).toMatchObject({
      rows: [
        {
          ...windowPin,
          activeWindow,
          state: 'earned',
          evidence: [
            expect.objectContaining({ reference: atStart.sourceId }),
            expect.objectContaining({ reference: atEnd.sourceId }),
          ],
        },
      ],
    });

    // The noticed award remains at version one after publication of version two.
    await operated('publish', { key: nextVersion.key, version: nextVersion.version });
    expect(await request(noticeProof(nextVersion.version), member, 404)).toMatchObject({ code: 'not_found' });
    expect(await request(noticesPath, member, 200)).toEqual([visibleNotice]);

    // Published progress fills the first page without creating extra awards or notices.
    for (let index = 0; index < ACHIEVEMENT_PAGE_SIZE; index++) {
      const pin = { key: `ahead-of-noticed-${String(index).padStart(2, '0')}`, version: 1 };
      await createAchievementDraft(pool, { ...visible, ...pin, approvedPosts: 100, adoptedCorrections: 0 });
      await publishAchievementDefinition(pool, pin);
    }
    const firstPage = await request<{ rows: { key: string }[]; next: string | null }>(memberPath, member, 200);
    expect(firstPage.rows).toHaveLength(ACHIEVEMENT_PAGE_SIZE);
    expect(firstPage.next).toBe(firstPage.rows.at(-1)?.key);
    expect(firstPage.rows.some(({ key }) => key === visible.key)).toBe(false);
    expect(await request(proofPath, member, 200)).toEqual(expectedProof);

    const grantor = nativeGrantor(system);
    const revokedGrant = await system.kernel.handle(
      new Request('https://content.test/v1/grants:revoke', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${grantor.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({
          resource: PLATFORM_RESOURCE,
          subject: { kind: 'account', id: accountId },
          actions: [trialGrant],
          valid: '(,)',
        }),
      }),
    );
    expect(revokedGrant.status, await revokedGrant.text()).toBe(200);
    expect(await request(proofPath, member, 403)).toMatchObject({ code: 'platform_closed' });
  } finally {
    await system.close();
  }
}, 180_000);
