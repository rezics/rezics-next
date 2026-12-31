import { isCatalogueTarget, type CollectionTarget } from '@rezics/operations/resource';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { partitionOf } from '../route/route.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import { syncSubjectListing } from './listing.ts';
import { selectReadingDeclaration } from './reading-signals.ts';
import { syncReadingTotals } from './reading-totals.ts';
import memberSubjects from './work-member-subjects.sql';
import { registerLibraryProjection } from './native-projection.ts';
import { registerLibraryErasure } from './erasure-participant.ts';
import { registerCollectionOrderWork } from './collection-order-work.ts';
import { registerCollectionPublicationWork } from './collection-publication-work.ts';
import { registerFollowActivityWork } from './follow-activity-work.ts';

const COLLECTION_LISTING_WORKFLOW = 'library.collectionListing';
const PAGE_SIZE = 100;
const SEGMENT_PAGES = 2;

export function registerLibraryWork(context: WorkContext): void {
  const { pool, client } = context;
  registerLibraryErasure(context);
  registerCollectionPublicationWork(context);
  registerFollowActivityWork(context);
  registerCollectionOrderWork(context);
  async function syncCollectionPage(
    collectionId: string,
    after: string,
    renew?: () => Promise<void>,
  ): Promise<string | null> {
    // The route/Collection/subject index bounds this seek, including tombstoned Collections.
    const subjects = await withBoundedReadConnection(pool, workStepDeadline(), (connection) =>
      memberSubjects.run(connection, {
        route: requireRoute(collectionId),
        collection_id: collectionId,
        after,
        limit: PAGE_SIZE,
      }),
    );
    // Release the Collection connection before entering any subject partition command.
    // A retry repeats the whole page against current source truth; completed syncs are no-ops.
    let renewed = Date.now();
    for (const { subjectId } of subjects) {
      if (renew && Date.now() - renewed >= 10_000) {
        await renew();
        renewed = Date.now();
      }
      if (subjectId === null) throw new Error('Collection member has no subject locator');
      await syncSubjectListing({ pool, client }, { subjectId, collectionId });
    }
    return subjects.length === PAGE_SIZE ? subjects[PAGE_SIZE - 1]!.subjectId : null;
  }
  // Replay only for independent, previously dispatched SDK originals.
  const syncPage = DBOS.registerStep<unknown, [string, string], string | null>(
    (collectionId, after) => syncCollectionPage(collectionId, after),
    { name: 'library.syncCollectionPage', ...COMMAND_STEP_RETRIES },
  );
  const continueListing = DBOS.registerStep<unknown, [string, string, string], void>(
    async (collectionId: string, after: string, root: string) => {
      await client.enqueue(
        {
          workflowName: COLLECTION_LISTING_WORKFLOW,
          workflowID: `${root}:${after}`,
          workflowIDReusePolicy: 'return-existing',
          queueName: 'workflows',
        },
        collectionId,
        after,
        root,
      );
    },
    { name: 'library.continueCollectionListing', ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow<unknown, [string, string?, string?], void>(
    async (
      collectionId: string,
      start: string = '00000000-0000-0000-0000-000000000000',
      root: string = DBOS.workflowID!,
    ) => {
      let after: string | null = start;
      for (let page = 0; page < SEGMENT_PAGES && after !== null; page++) after = await syncPage(collectionId, after);
      // A finite segment retains only an immutable source locator in existing DBOS work.
      if (after !== null) await continueListing(collectionId, after, root);
    },
    { name: COLLECTION_LISTING_WORKFLOW },
  );
  registerLibraryProjection(context, {
    name: 'library_reading_declaration',
    types: ['com.rezics.library.reading-declaration.changed.v1'],
    async run(event) {
      const { subjectId, revision } = event.data as { subjectId: string; revision: string };
      const source = /^urn:rezics:log:(\d+)\.([1-9]\d*)$/.exec(event.source);
      if (!source || partitionOf(requireRoute(revision)) !== Number(source[1]) || !/^\d{1,19}$/.test(event.sequence))
        throw new TypeError('Invalid reading declaration source');
      await selectReadingDeclaration(pool, subjectId, revision, Number(source[2]), event.sequence);
    },
  });
  registerLibraryProjection(context, {
    name: 'library_reading_totals',
    types: ['com.rezics.library.reading-totals.changed.v1'],
    async run(event) {
      const { partition, subjectId } = event.data as { partition: number; subjectId: string };
      if (!event.source.startsWith(`urn:rezics:log:${partition}.`))
        throw new TypeError('Reading totals event has the wrong source');
      await syncReadingTotals(pool, partition, subjectId);
    },
  });
  registerLibraryProjection(context, {
    name: 'library_member_listing',
    types: ['com.rezics.library.collection.member.changed.v1'],
    async run(event) {
      const { target, collectionId } = event.data as { target: CollectionTarget; collectionId: string };
      if (!isCatalogueTarget(target)) return;
      const subjectId = target.id;
      await syncSubjectListing({ pool, client }, { subjectId, collectionId });
    },
  });
  registerLibraryProjection(context, {
    name: 'library_collection_listing',
    types: ['com.rezics.library.collection.listing.changed.v1'],
    start(event) {
      const { collectionId } = event.data as { collectionId: string };
      let after = '00000000-0000-0000-0000-000000000000';
      return async (renew) => {
        const next = await syncCollectionPage(collectionId, after, renew);
        if (next === null) return false;
        after = next;
        return true;
      };
    },
    async run(event) {
      const { collectionId } = event.data as { collectionId: string };
      await client.enqueue(
        {
          workflowName: COLLECTION_LISTING_WORKFLOW,
          workflowID: event.id,
          workflowIDReusePolicy: 'return-existing',
          queueName: 'workflows',
        },
        collectionId,
      );
    },
  });
}
