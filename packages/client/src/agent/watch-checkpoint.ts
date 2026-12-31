import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { changesInput, type ChangeScope } from './changes-checkpoint.ts';
import type { ReaderSyncStore } from './reader-sync-checkpoint.ts';
import { request, ruleSchema, type PersonalRule } from './rule-contract.ts';
import { AgentError, closed, id } from './runtime.ts';

export type WatchStore = ReaderSyncStore;
export type WatchSource =
  | { scope: ChangeScope }
  | { rule: Extract<PersonalRule, { kind: 'following' | 'collection_additions' }> };

export const watchName = t.String({ pattern: '^[a-z][a-z0-9_-]{0,47}$' });
export const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
const positive = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
const nullableTime = t.Union([positive, t.Null()]);
const source = t.Union([
  t.Object({ scope: changesInput.properties.scope }, closed),
  t.Object({ rule: ruleSchema }, closed),
]);
const changePoint = t.Required(changesInput).properties.checkpoint;
const bookmark = t.Union([t.Null(), changePoint, t.Required(request).properties.checkpoint]);
export type Bookmark = Static<typeof bookmark>;
export const positions = t.Array(t.Integer({ minimum: 1, maximum: 20 }), {
  minItems: 1,
  maxItems: 20,
  uniqueItems: true,
});
export const receipt = t.Object(
  { watchId: id, version: positive, checkedAt: positive, digest, replay: t.Optional(changePoint) },
  closed,
);
const record = t.Object(
  {
    watchId: id,
    name: watchName,
    origin: t.String({ minLength: 1, maxLength: 1024 }),
    accountId: id,
    sessionId: t.Union([t.String({ minLength: 1, maxLength: 512 }), t.Null()]),
    source,
    expiresAt: positive,
    paused: t.Boolean(),
    complete: bookmark,
    pending: bookmark,
    completedAt: nullableTime,
    gapAt: nullableTime,
    accepted: t.Union([t.Null(), t.Object({ page: digest, positions, replay: t.Optional(changePoint) }, closed)]),
  },
  closed,
);
export type Watch = Omit<Static<typeof record>, 'source'> & { source: WatchSource };
export type WatchVersion = { version: number; watchId: string | null };

export function unavailable(): never {
  throw new AgentError('Check the watch, account, session and expiry in the owner terminal.', {
    code: 'watch_unavailable',
    next: 'check_access',
  });
}

export function changed(): never {
  throw new AgentError('The watch or its evidence changed. Read the current page again.', {
    code: 'watch_changed',
    next: 'review_state',
  });
}

export function checkSource(value: unknown): asserts value is WatchSource {
  if (
    !Value.Check(source, value) ||
    ('rule' in value && value.rule.kind !== 'following' && value.rule.kind !== 'collection_additions')
  )
    throw new AgentError('Choose a single change scope, Following rule or Collection additions rule.');
}

function checkRecord(value: unknown): asserts value is Watch {
  if (!Value.Check(record, value)) unavailable();
  checkSource(value.source);
  if ((!value.complete && !value.pending) || Boolean(value.complete) !== Boolean(value.completedAt)) unavailable();
  const completions = 'scope' in value.source && value.source.scope.kind === 'completions';
  if ((completions && !value.complete) || (value.accepted && completions !== !!value.accepted.replay)) unavailable();
  for (const point of [value.complete, value.pending]) {
    if (!point) continue;
    if ('scope' in value.source) {
      if (typeof point !== 'string') unavailable();
    } else if (typeof point === 'string' || point.position.kind !== value.source.rule.kind) unavailable();
  }
}

export function load(store: WatchStore) {
  const { version, value } = store.load();
  if (!Number.isSafeInteger(version) || version < 0 || (!version && value !== null)) unavailable();
  if (value !== null) checkRecord(value);
  return { version, watch: value };
}

export function loadVersion(store: WatchStore, expected: WatchVersion) {
  const row = load(store);
  if (!expected || row.version !== expected.version || (row.watch?.watchId ?? null) !== expected.watchId) changed();
  return row;
}

function summary(version: number, watch: Watch | null) {
  if (!watch) return { version, watchId: null, state: 'empty' as const };
  const { complete, pending, accepted, paused, ...selection } = watch;
  return {
    ...selection,
    version,
    state: paused ? ('paused' as const) : Date.now() >= watch.expiresAt ? ('expired' as const) : ('active' as const),
    baselineReady: !!complete,
    continuing: !!pending,
    acknowledged: accepted?.positions ?? [],
  };
}

export function save(store: WatchStore, version: number, watch: Watch | null) {
  if (watch) checkRecord(watch);
  if (!store.save(version, watch)) changed();
  return summary(version + 1, watch);
}

/** Owner-only offline controls. Never return bookmarks, stored digests or prior source evidence. */
export function inspectWatch(store: WatchStore) {
  const { version, watch } = load(store);
  return summary(version, watch);
}

export function pauseWatch(store: WatchStore, expected: WatchVersion) {
  const { version, watch } = loadVersion(store, expected);
  if (!watch) unavailable();
  return save(store, version, { ...watch, paused: true });
}

export function removeWatch(store: WatchStore, expected: WatchVersion) {
  const { version, watch } = loadVersion(store, expected);
  if (!watch) unavailable();
  return save(store, version, null);
}
