import { isDeepStrictEqual } from 'node:util';
import { chooseLabel, type Release } from '@rezics/definitions';
import { systemClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import type { AccountActor } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { admitGroup, readAccountDiscoverySummaries, readPublicViews } from './access-port.ts';
import type { LibraryPresentationDependencies } from './adapters/presentation.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';
import { peekLibraryDomain } from './domain-binding.ts';
import { withFollowAccountTargets } from './follow-contribution.ts';
import { admitPrivateFollowRead } from './follow-read-admission.ts';
import { createFollowCommands } from './follows.ts';
import { resolveLibraryProfilePin } from './profile.ts';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import entries from './followed-library-records.sql';

const collections = { group: 'collections', clientAction: 'collection:read' } as const;
export const followedRecordRequirements = {
  'x-required-actions': ['follow:list', collections.clientAction],
  'x-required-exposures': ['gate:personal_library', `gate:${collections.group}`],
} as const;

const followWindow = 20;
const previewSize = 2;

type Context = LibraryPresentationDependencies & { actor: AccountActor; deadline: number };

/** No reverse Subject index. Probe only public entries for these admitted owners, by complete primary key. */
function publicStates({ pool, deadline }: Context, subjectId: string, owners: string[]) {
  return withCollectionReadSnapshot(pool, deadline, async (client) => {
    const views = await readPublicViews(client, owners);
    const groups = new Map<number, { routes: number[]; account_ids: string[] }>();
    for (const id of owners) {
      const route = routeOf(id);
      if (route === null || !views.get(id)?.collections) continue;
      const home = partitionOf(route);
      let group = groups.get(home);
      if (!group) {
        group = { routes: [], account_ids: [] };
        groups.set(home, group);
      }
      group.routes.push(route);
      group.account_ids.push(id);
    }
    const result = new Map<string, { epoch: number; row: Awaited<ReturnType<typeof entries.run>>[number] }>();
    for (const home of await readPartitions(client, [...groups.keys()])) {
      if (home.writeState !== 'active' || home.movedTo !== null) continue;
      const rows = await entries.run(client, {
        partition: home.partitionNo,
        subject_id: subjectId,
        ...groups.get(home.partitionNo)!,
      });
      for (const row of rows) result.set(row.accountId, { epoch: home.epoch, row });
    }
    return result;
  });
}

/** A preview in the viewer's existing Follow order. Empty has no population or activity meaning. */
export async function readFollowedLibraryRecords(context: Context, subjectId: string, languages: readonly string[]) {
  const { pool, actor, deadline } = context;
  if (!followedRecordRequirements['x-required-actions'].every((action) => actor.scopes.includes(action)))
    throw new ProblemError('forbidden');
  if (routeOf(subjectId) === null) throw new ProblemError('invalid_request');
  await admitGroup({
    pool,
    actor,
    deadline,
    access: () => context.access,
    clock: context.clock ?? systemClock,
    ...collections,
  });
  const admitted = await admitPrivateFollowRead(pool, actor, deadline);
  const follows = createFollowCommands(context);
  const select = () =>
    follows.listFollows(
      actor,
      {
        targetType: 'subject',
        accountKind: 'actor',
        cursor: null,
        limit: followWindow,
      },
      deadline,
      admitted,
    );
  const edges = await select();
  if (!edges.length) return [];
  const visible = await readSubjectSummaryObservation(context, [subjectId, ...edges.map((edge) => edge.targetId)]);
  const work = visible.summaries.get(subjectId);
  if (work?.id !== subjectId) return [];
  const targets = await withFollowAccountTargets(
    pool,
    edges.flatMap(({ targetId }) => {
      const target = visible.summaries.get(targetId);
      return target?.id === targetId ? [{ targetId, target }] : [];
    }),
    'actor',
    deadline,
  );
  const owners = new Map<string, string>();
  for (const { targetId, target } of targets) {
    if (target && target.id !== actor.accountId) owners.set(target.id, targetId);
  }
  if (!owners.size) return [];
  const observed = await publicStates(context, subjectId, [...owners.keys()]);
  const candidates = [...owners].flatMap(([id, target]) => {
    const row = observed.get(id)?.row;
    const pin = row && decodeLibraryProfilePin(row.profilePin);
    return row && pin?.acceptingType === work.type ? [{ id, target, pin, state: row.state }] : [];
  });
  const readReleases = peekLibraryDomain()?.identityDisclosure?.readBaseReleases;
  if (!candidates.length || !readReleases) return [];
  // Keep stored status meaning across Definitions updates. Never guess a label from today's profile.
  const digests = [...new Set(candidates.map(({ pin }) => pin.releaseDigest))];
  const releases = await withRequestDeadline(deadline, () => readReleases(pool, digests, 4));
  const ids = candidates.map(({ id }) => id);
  const accounts = await readAccountDiscoverySummaries(context, ids, { context: true, languages });
  const records = candidates
    .flatMap(({ id, target, pin, state }) => {
      const account = accounts.get(id);
      const binding = account?.context?.followTarget;
      if (
        !account?.handle ||
        account.accountKind !== 'actor' ||
        account.automated ||
        binding?.state !== 'available' ||
        binding.id !== target
      )
        return [];
      const release = releases.get(pin.releaseDigest);
      if (!release) return [];
      const profile = resolveLibraryProfilePin({ digest: pin.releaseDigest, release: release as Release }, pin);
      const meaning = profile?.entryStateSet?.states.find((value) => value.id === state);
      const label = meaning && chooseLabel(meaning.labels, languages);
      return label ? [{ accountId: id, handle: account.handle, displayName: account.displayName, state, label }] : [];
    })
    .slice(0, previewSize);
  if (!records.length || !(await visible.current()) || !isDeepStrictEqual(edges, await select())) return [];
  // Recheck both consent switches and the exact entry incarnation after foreign reads.
  const current = await publicStates(
    context,
    subjectId,
    records.map((record) => record.accountId),
  );
  await admitPrivateFollowRead(pool, actor, deadline, admitted);
  return records.filter(({ accountId }) => isDeepStrictEqual(observed.get(accountId), current.get(accountId)));
}
