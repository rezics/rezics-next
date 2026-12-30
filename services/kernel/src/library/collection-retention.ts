import { requireLibraryDomain } from './domain-binding.ts';
import { collectionMutationApplication } from './collection-mutation.ts';
import type { CollectionCleanupPage, CollectionRetirementEpisode } from './contract/index.ts';
import type { Pool } from 'pg';
import {
  noEffect,
  runCommand,
  type CommandTransaction,
} from '../command/command.ts';
import { partitionOf } from '../route/route.ts';
import { requireRoute } from './collection-command-work.ts';
import { withCollectionRetentionDeclaration } from './collection-retention-bounds.ts';
import { executeCollectionRetentionQuery } from './collection-retention-execution.ts';
import lock from './collection-retention-lock.sql';
import members from './collection-retention-members.sql';
import titles from './collection-title-drain.sql';
import facts from './collection-retention-facts.sql';
import state from './collection-retention-state.sql';
import references from './collection-retention-references.sql';
import metadata from './collection-retention-metadata.sql';
import metadataHistory from './collection-metadata-history-cleanup.sql';
import head from './collection-retention-head.sql';
import retireFence from './native-source-custody-retire-fence.sql';
import terminalScope from './erasure-scope.sql';
type LockedCollection = NonNullable<Awaited<ReturnType<typeof lock.run>>>;

function retentionNative() {
  const native = requireLibraryDomain().collectionRetentionNative;
  if (!native) throw new TypeError('Collection retention effects are not composed');
  return native;
}


/** Caller holds the current owning head and native account fence through commit.
 * Repeated first-remaining indexed pages are their own crash-safe physical frontier.
 * Public source evidence stays intact until the real Source/disposition producer is installed.
 */
async function removeLocalPage(
  tx: CommandTransaction,
  route: number,
  collectionId: string,
  accountId: string,
  parent: LockedCollection,
  episode: CollectionRetirementEpisode,
): Promise<CollectionCleanupPage> {
  const args = { route, collection_id: collectionId };
  // The parent and account are fenced. A derivative has no public provenance
  // obligation and must drain even if the source itself is retained.
  const retired = await executeCollectionRetentionQuery('titles', titles, tx, { ...args, build: null, version: null });
  if (!retired) throw new Error('Unknown Collection title disposition');
  if (retired.removed) return { status: 'progress', removed: retired.removed };
  return collectionMutationApplication().removeRetainedPage(tx, parent, {
    retireCapture: () => retentionNative().retireCapture(tx, { accountId, collectionId, episode }),
    children: [
      () => executeCollectionRetentionQuery('members', members, tx, args).then((rows) => rows.length),
      () => executeCollectionRetentionQuery('facts', facts, tx, args).then((rows) => rows.length),
      async () => ((await executeCollectionRetentionQuery('state', state, tx, args)) ? 1 : 0),
      () => executeCollectionRetentionQuery('references', references, tx, args).then((rows) => rows.length),
      () =>
        executeCollectionRetentionQuery('metadata', metadata, tx, { ...args, account_id: accountId }).then(
          (rows) => rows.length,
        ),
      () => executeCollectionRetentionQuery('metadataHistory', metadataHistory, tx, args).then((rows) => rows.length),
    ],
    async removeHead() {
      const result = await executeCollectionRetentionQuery('head', head, tx, {
        ...args,
        account_id: accountId,
        revision: parent.revision,
        source_generation: parent.sourceGeneration,
      });
      return !!result;
    },
    async retireFence() {
      await executeCollectionRetentionQuery('retireFence', retireFence, tx, { ...args, account_id: accountId });
    },
  });
}
/** Exact local seam for the existing terminal participant, inside its receipted command.
 * This never returns an Access ACK, source disposition, or global erasure certificate.
 */
export async function purgeTerminalCollectionPage(
  tx: CommandTransaction,
  input: { accountId: string; collectionId: string; retainedGeneration?: string },
): Promise<CollectionCleanupPage> {
  const route = requireRoute(input.accountId);
  if (requireRoute(input.collectionId) !== route) throw new TypeError('Foreign terminal Collection');
  if (
    !(await executeCollectionRetentionQuery('terminalScope', terminalScope, tx, { route, account_id: input.accountId }))
  )
    throw new Error('Collection cleanup requires the current native terminal obligation');
  let parent = await executeCollectionRetentionQuery('lock', lock, tx, {
    route,
    collection_id: input.collectionId,
  });
  if (
    !parent ||
    parent.accountId === null ||
    (input.retainedGeneration !== undefined && parent.accountId !== input.accountId)
  )
    return { status: 'stale', removed: 0 };
  if (parent.accountId !== input.accountId) throw new Error('Foreign terminal Collection owner');
  if (
    input.retainedGeneration !== undefined &&
    !(
      await tx.query('SELECT 1 WHERE library.may_deidentify_frozen_output($1,$2,$3)', [
        route,
        input.collectionId,
        input.retainedGeneration,
      ])
    ).rowCount
  )
    return { status: 'retained', removed: 0, custody: 'collection_source_and_destination_disposition' };
  const saved = await retentionNative().purgeSaved(tx, input);
  if (saved) return saved;
  parent = await executeCollectionRetentionQuery('lock', lock, tx, {
    route,
    collection_id: input.collectionId,
  });
  if (!parent) return { status: 'stale', removed: 0 };
  return withCollectionRetentionDeclaration('terminalSharedCleanup', () =>
    removeLocalPage(tx, route, input.collectionId, input.accountId, parent, { kind: 'terminal' }),
  );
}

/** Reinspect the exact frozen generation after its committed successor becomes visible. */
export async function reinspectFrozenCollection(
  pool: Pool,
  input: { accountId: string; collectionId: string; retainedGeneration: string },
  deadline: number,
) {
  const partition = partitionOf(requireRoute(input.accountId));
  return (
    await runCommand(pool, { maintenance: true, partition, deadline }, async (tx) => {
      const page = await purgeTerminalCollectionPage(tx, input);
      if (!page.removed) return noEffect(page);
      return {
        value: page,
        events: [
          {
            type: 'com.rezics.library.account-graph.purged.v1',
            subject: input.accountId,
            data: { accountId: input.accountId, kind: 'collectionLocal', removed: page.removed },
          },
        ],
      };
    })
  ).value;
}
