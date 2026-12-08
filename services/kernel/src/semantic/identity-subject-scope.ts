import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { routeOf } from '../route/route.ts';
import {
  prepareReleasedIdentityScopePoint,
  readReleasedIdentityMappingPointInSnapshot,
  readReleasedIdentityMappingsInSnapshot,
  type IdentityMappingReadOptions,
} from './identity-adapters/identity-epoch-read.ts';
import { comparableIdentityEvidence } from './identity-core/index.ts';
import {
  identityScopeGroup,
  identityScopeSubjects,
  type IdentityScopeGroup,
  type IdentityScopeSubject,
} from './identity-subject-scope-queries.ts';

const PAGE_ORIGINALS = 16;
export const IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS = 4096;

export type IdentitySubjectScopeFrontier = Readonly<{ after: string; seen: number }>;
export type IdentitySubjectScope = Readonly<{
  state: 'ready';
  terminal: string;
  basis: string;
  home: number;
  generation: string;
  epoch: bigint;
  count: number;
}>;
type ScopeResult = IdentitySubjectScope | { state: 'missing' | 'unavailable' };
type ScopePage = Readonly<{
  state: 'ready';
  pageBasis: string;
  visibleOriginals: readonly string[];
  next: IdentitySubjectScopeFrontier | null;
}>;
type Client = Pick<PoolClient, 'query'>;
type MappingObservation = Awaited<ReturnType<typeof readReleasedIdentityMappingPointInSnapshot>>;

function fingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

async function subjectStates(client: Client, ids: readonly string[]) {
  return (await client.query<IdentityScopeSubject>(identityScopeSubjects('$1', '$2'), [ids, ids.map(routeOf)])).rows;
}

function observedScope(
  requested: string,
  selected: MappingObservation,
  states: IdentityScopeSubject[],
  group: IdentityScopeGroup | null | undefined,
  canonical?: MappingObservation,
): ScopeResult {
  const original = selected.mappings[0];
  const home = selected.evidence.sourceRows[0]?.control_partition;
  if (original?.state !== 'mapped' || home == null) return { state: 'unavailable' };
  const { terminal, epoch } = original;
  const count = Number(group?.observed_count);
  if (!group || !Number.isSafeInteger(count) || count < 1 || count > IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS)
    return { state: 'unavailable' };
  const basis = fingerprint([
    requested,
    terminal,
    group,
    states,
    comparableIdentityEvidence(selected.evidence),
    canonical ? comparableIdentityEvidence(canonical.evidence) : null,
  ]);
  return { state: 'ready', terminal, basis, home, generation: group.generation, epoch, count };
}

/** Decode only a direct, visible terminal on the embedding query's snapshot. */
export function prepareDirectIdentitySubjectScope(requested: string) {
  const point = prepareReleasedIdentityScopePoint(requested);
  return {
    text: point.text,
    values: point.values,
    decode(row: Parameters<typeof point.decode>[0]): ScopeResult {
      const selected = point.decode(row);
      const original = selected.mappings[0];
      const direct = selected.directScope;
      if (original?.state !== 'mapped' || original.terminal !== requested || !direct) return { state: 'unavailable' };
      if (direct.subjects.length !== 1 || direct.subjects[0]?.visibility !== 'visible') return { state: 'missing' };
      return observedScope(requested, selected, direct.subjects, direct.group);
    },
  };
}

/**
 * The caller supplies an owned repeatable-read snapshot and applies current
 * Access decisions before reading members of the resolved terminal.
 */
export async function readIdentitySubjectScope(
  client: Client,
  requested: string,
  options?: IdentityMappingReadOptions,
): Promise<ScopeResult> {
  const readMapping = (
    original: string,
    withDirectScope = false,
  ): ReturnType<typeof readReleasedIdentityMappingPointInSnapshot> =>
    options?.coLocatedHomes
      ? readReleasedIdentityMappingPointInSnapshot(client, original, withDirectScope)
      : readReleasedIdentityMappingsInSnapshot(client, [original]);
  const selected = await readMapping(requested, true);
  const original = selected.mappings[0];
  if (original?.state === 'absent') return { state: 'missing' };
  if (original?.state !== 'mapped') return { state: 'unavailable' };

  const terminal = original.terminal;
  // A split can keep a restored terminal's group in the prior group's control home.
  const home = selected.evidence.sourceRows[0]?.control_partition;
  if (home == null || routeOf(terminal) === null) return { state: 'unavailable' };
  const canonical = terminal === requested ? selected : await readMapping(terminal);
  const target = canonical.mappings[0];
  if (
    target?.state !== 'mapped' ||
    target.terminal !== terminal ||
    target.epoch !== original.epoch ||
    canonical.evidence.sourceRows[0]?.control_partition !== home
  )
    return { state: 'unavailable' };

  const endpoints = [...new Set([requested, terminal])];
  const direct = terminal === requested ? selected.directScope : undefined;
  const states = direct ? direct.subjects : await subjectStates(client, endpoints);
  if (states.length !== endpoints.length || states.some((state) => state.visibility !== 'visible'))
    return { state: 'missing' };

  const group = direct
    ? direct.group
    : (
        await client.query<IdentityScopeGroup>(identityScopeGroup('$1', '$2', '$3', '$4'), [
          home,
          terminal,
          original.epoch.toString(),
          endpoints,
        ])
      ).rows[0];
  return observedScope(requested, selected, states, group, terminal === requested ? undefined : canonical);
}

/** Seek one window of the published directory in the scope's own snapshot. */
export async function readIdentitySubjectScopePage(
  client: Client,
  requested: string,
  scope: IdentitySubjectScope,
  frontier: IdentitySubjectScopeFrontier | null,
): Promise<ScopePage | { state: 'unavailable' }> {
  const { terminal, home, generation, epoch, count } = scope;
  const seen = frontier?.seen ?? 0;

  const aliasLimit = frontier ? PAGE_ORIGINALS : PAGE_ORIGINALS - 1;
  const aliases = (
    await client.query<{ original: string }>(
      `SELECT original FROM semantic.identity_epoch_original
       WHERE partition_no=$1 AND generation=$2 AND terminal=$3 AND present AND original<>$3
         ${frontier ? 'AND original>$5::uuid' : ''}
       ORDER BY original LIMIT $4`,
      [home, generation, terminal, aliasLimit + 1, ...(frontier ? [frontier.after] : [])],
    )
  ).rows.map((row) => row.original);
  const scanned = frontier ? aliases.length : aliases.length + 1;
  // A short directory page is exhaustion only if the published cardinality
  // accounts for every consumed member. The extra key must still fit that count.
  const more = aliases.length > aliasLimit;
  if (seen >= count || seen + scanned > count || (!more && seen + scanned !== count)) return { state: 'unavailable' };

  const pageAliases = aliases.slice(0, aliasLimit);
  const otherOriginals = pageAliases.filter((id) => id !== requested);
  const membership = otherOriginals.length
    ? await readReleasedIdentityMappingsInSnapshot(client, otherOriginals)
    : null;
  if (
    membership?.mappings.some(
      (member) => member.state !== 'mapped' || member.terminal !== terminal || member.epoch !== epoch,
    ) ||
    membership?.evidence.sourceRows.some((member) => member.control_partition !== home)
  )
    return { state: 'unavailable' };
  const memberStates = otherOriginals.length ? await subjectStates(client, otherOriginals) : [];
  if (memberStates.length !== otherOriginals.length) return { state: 'unavailable' };
  const visible = new Set([requested, terminal]);
  for (const state of memberStates) if (state.visibility === 'visible') visible.add(state.id);
  const originals = frontier ? pageAliases : [terminal, ...pageAliases];
  return {
    state: 'ready',
    pageBasis: fingerprint([originals, memberStates, membership && comparableIdentityEvidence(membership.evidence)]),
    visibleOriginals: originals.filter((id) => visible.has(id)),
    next: more ? { after: pageAliases.at(-1)!, seen: seen + originals.length } : null,
  };
}
