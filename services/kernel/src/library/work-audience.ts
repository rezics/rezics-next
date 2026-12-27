import { isDeepStrictEqual } from 'node:util';
import { chooseLabel, type Release } from '@rezics/definitions';
import { PlatformClosedError } from '../access/contract/errors.ts';
import { systemClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import { admitGroup, readAccountDiscoverySummaries } from './access-port.ts';
import type { LibraryPresentationDependencies } from './adapters/presentation.ts';
import { withCollectionReadSnapshot } from './collection-read-connection.ts';
import { peekLibraryDomain } from './domain-binding.ts';
import { admitPrivateFollowRead } from './follow-read-admission.ts';
import { selectLibraryProfile } from './profile.ts';
import pins from './work-audience-releases.sql';
import audience from './work-audience.sql';

const roles = ['active', 'planned'] as const;
type Role = (typeof roles)[number];
type Selection = { subjectId: string; role?: Role; following?: 'true'; cursor?: string };
type Context = LibraryPresentationDependencies & { actor: Actor; deadline: number };
const first = '00000000-0000-0000-0000-000000000000';

async function followViewer(context: Context) {
  const { pool, actor, deadline } = context;
  if (actor.kind !== 'account' || !actor.scopes.includes('follow:list') || !actor.scopes.includes('collection:read'))
    return null;
  try {
    await admitGroup({
      pool,
      actor,
      deadline,
      access: () => context.access,
      clock: context.clock ?? systemClock,
      group: 'personal_library',
      clientAction: 'follow:list',
    });
  } catch (error) {
    if (error instanceof PlatformClosedError) return null;
    throw error;
  }
  return admitPrivateFollowRead(pool, actor, deadline);
}

/** Resolve roles once per original release. The same state ID can mean something else on a later release. */
async function readPopulation(
  context: Context,
  selection: Selection,
  workType: string,
  languages: readonly string[],
  viewer: Awaited<ReturnType<typeof followViewer>>,
  after: string,
) {
  const readReleases = peekLibraryDomain()?.identityDisclosure?.readBaseReleases;
  if (!readReleases) throw new ProblemError('dependency_unavailable');
  const work = { subject_id: selection.subjectId, work_type: workType };
  return withCollectionReadSnapshot(context.pool, context.deadline, async (client) => {
    const digests = (await pins.run(client, work)).flatMap(({ digest }) => (digest ? [digest] : []));
    const meanings = [];
    // Keep at most four cold bodies in a batch. Retain only the selected labels and join keys.
    for (let offset = 0; offset < digests.length; offset += 4) {
      const releases = await readReleases(client, digests.slice(offset, offset + 4), 4);
      for (const [digest, release] of releases) {
        const profile = release ? selectLibraryProfile(release as Release, workType) : null;
        if (!profile || !profile.entryStateSet) continue;
        for (const { id, role, labels } of profile.entryStateSet.states) {
          if ((role !== 'active' && role !== 'planned') || (selection.role && selection.role !== role)) continue;
          const label = chooseLabel(labels, languages);
          if (label) meanings.push({ digest, profile: profile.id, state: id, role, label });
        }
      }
    }
    const rows = meanings.length
      ? await audience.run(client, {
          ...work,
          digests: meanings.map((m) => m.digest),
          profiles: meanings.map((m) => m.profile),
          states: meanings.map((m) => m.state),
          roles: meanings.map((m) => m.role),
          viewer_id: viewer?.accountId ?? null,
          viewer_route: viewer?.route ?? null,
          following_only: !!selection.following,
          preview: !selection.role,
          after_id: after,
          take: selection.role ? 21 : 3,
        })
      : [];
    return { rows, meanings };
  });
}

export async function readWorkAudience(context: Context, selection: Selection, languages: readonly string[]) {
  const { pool, actor, deadline } = context;
  const { subjectId, role, following, cursor } = selection;
  if (routeOf(subjectId) === null || (!role && (following || cursor !== undefined)))
    throw new ProblemError('invalid_request');
  const viewer = await followViewer(context);
  if (following && !viewer) throw new ProblemError('forbidden');
  const visible = await readSubjectSummaryObservation(context, [subjectId]);
  const work = visible.summaries.get(subjectId);
  if (work?.id !== subjectId) throw new ProblemError('not_found');
  const binding = {
    operation: 'library_record.audience',
    parameters: {
      subjectId,
      type: work.type,
      role: role ?? null,
      following: !!following,
      account: actor.kind === 'account' ? actor.accountId : null,
      authnEpoch: actor.kind === 'account' ? actor.authnEpoch : null,
      viewer: viewer?.accountId ?? null,
    },
  };
  const epoch = viewer?.epoch ?? 1;
  const position = cursor === undefined ? null : decodeCursor(context.tokens, binding, cursor);
  if (
    position &&
    (!position.ok ||
      position.epoch !== epoch ||
      position.after.length !== 1 ||
      typeof position.after[0] !== 'string' ||
      routeOf(position.after[0]) === null)
  )
    throw new ProblemError('invalid_cursor');
  const after = position?.ok ? String(position.after[0]) : first;
  const read = () => readPopulation(context, selection, work.type, languages, viewer, after);
  const observed = await read();
  const { rows, meanings } = observed;
  const ids = rows.flatMap((row) => (row.accountId ? [row.accountId] : [])).slice(0, 20);
  const accounts = await readAccountDiscoverySummaries(context, ids, { context: true, languages });
  const groups = (role ? [role] : roles).map((activity) => {
    const selected = rows.filter((row) => row.activity === activity);
    const count = Number(selected[0]?.total ?? 0);
    if (!Number.isSafeInteger(count)) throw new ProblemError('dependency_unavailable');
    const page = selected.slice(0, 20);
    const records = page.flatMap((row) => {
      const { accountId, state } = row;
      if (!accountId || !state) return [];
      const account = accounts.get(accountId);
      if (!account?.handle || account.handle !== row.handle || account.accountKind !== 'actor' || account.automated)
        return [];
      const label = meanings.find((m) => m.digest === row.digest && m.state === state)?.label;
      if (!label) return [];
      const target = account.context?.followTarget;
      const targetId = target?.state === 'available' && target.id === row.target ? target.id : null;
      const follows = viewer && viewer.accountId !== accountId && targetId ? row.followed : null;
      if (following && !follows) return [];
      return [
        {
          accountId,
          state,
          label,
          handle: account.handle,
          displayName: account.displayName,
          avatar: account.avatar ? { ...account.avatar, variants: [...account.avatar.variants] } : null,
          targetId,
          following: follows,
        },
      ];
    });
    const last = page.at(-1)?.accountId;
    const next =
      role && selected.length > page.length && last
        ? encodeCursor(context.tokens, binding, { epoch, after: [last] })
        : null;
    return { role: activity, count, records, next };
  });
  // No owner lock or snapshot spans account hydration. Withdraw changed names, totals and page boundaries together.
  if ((rows.length && !isDeepStrictEqual(rows, (await read()).rows)) || !(await visible.current()))
    throw new ProblemError('stale_cursor');
  if (viewer) await admitPrivateFollowRead(pool, actor, deadline, viewer);
  return { subjectId, groups };
}
