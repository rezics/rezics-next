import { memoizedValue } from '../../../memoized.ts';
import { RealmEntryPresentationSchema } from '../../../community/realm-discovery-entry-contract.ts';
import type { Static } from 'typebox';
import type { DiscoveryUnionHit } from '../../discovery.ts';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { MatchEvidenceSchema } from '../match-evidence-schema.ts';
import { closed, id, unavailable, evidenceOrDefault, admitIdentity } from './primitives.ts';
function realmKey() {
  return memoizedValue(realmKey, () =>
    t.Object(
      { owner: t.Literal('community'), kind: t.Literal('realm'), route: t.Integer({ minimum: 0, maximum: 65535 }), id },
      closed,
    ),
  );
}
function realmSummary() {
  return memoizedValue(realmSummary, () =>
    t.Object(
      {
        presentation: t.Optional(RealmEntryPresentationSchema()),
        id,
        title: t.String({ minLength: 1 }),
        address: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
        summary: t.Optional(t.String()),
      },
      closed,
    ),
  );
}
export function RealmHitSchema() {
  return memoizedValue(RealmHitSchema, () =>
    t.Object(
      {
        key: realmKey(),
        summary: t.Object({ kind: t.Literal('realm'), value: realmSummary() }, closed),
        matchEvidence: MatchEvidenceSchema,
      },
      closed,
    ),
  );
}

export type RealmHttpHit = Static<ReturnType<typeof RealmHitSchema>>;
type RealmHit = Extract<DiscoveryUnionHit, { summary: { kind: 'realm' } }>;
function check() {
  return memoizedValue(check, () => Compile(RealmHitSchema()));
}

export function admitRealmHit(value: unknown): asserts value is RealmHit {
  const admitted = evidenceOrDefault(value);
  if (!check().Check(admitted)) unavailable();
  const hit = admitted as RealmHttpHit;
  admitIdentity(hit);
  const { key, matchEvidence } = hit;
  if (key.owner !== 'community' || key.kind !== 'realm') unavailable();
  if (matchEvidence.state !== 'unsupported') unavailable();
}

import type { DiscoveryHttpPage } from './page.ts';
export function admitRealmEntries(page: DiscoveryHttpPage) {
  const realms = page.hits.filter((hit) => hit.summary.kind === 'realm');
  for (const hit of realms) {
    if (hit.summary.kind !== 'realm') continue;
    const value = hit.summary.value,
      presentation = value.presentation;
    if (
      presentation &&
      (presentation.identity.id !== value.id ||
        (presentation.visibility === 'protected' &&
          (presentation.joinPolicy === 'open' || presentation.avatar.state !== 'none')) ||
        (presentation.avatar.state === 'available' && presentation.avatar.realmId !== value.id))
    )
      unavailable();
  }
  if (page.realmEntries) {
    if (page.realmEntries.rows.length !== realms.length || Buffer.byteLength(JSON.stringify(page.realmEntries)) > 65536)
      unavailable();
    page.realmEntries.rows.forEach((row, index) => {
      const hit = realms[index]!;
      if (hit.summary.kind !== 'realm') return unavailable();
      const value = hit.summary.value;
      if (
        !value.presentation ||
        row.id !== hit.key.id ||
        (row.destination.kind === 'realm' &&
          (row.destination.realmId !== value.id || row.destination.address !== value.address)) ||
        (row.entry === 'allowed' && row.destination.kind === 'unavailable') ||
        (row.entry === 'preview') !== (value.presentation.visibility === 'protected') ||
        (value.presentation.joinPolicy !== 'open' && (row.admission === 'allowed' || row.admission === 'sign-in')) ||
        (row.entry === 'preview'
          ? row.destination.kind !== 'realm' || row.admission !== 'unavailable' || row.follow.state !== 'unavailable'
          : page.realmEntries!.reader === null
            ? row.follow.state !== 'sign-in'
            : row.follow.state === 'sign-in' || (row.follow.state === 'current' && row.follow.action === 'sign-in'))
      )
        unavailable();
    });
  }
}
