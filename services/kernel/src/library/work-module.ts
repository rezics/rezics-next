import { maintenancePartitionPage } from './maintenance-route-sweep.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { PARTITIONS } from '../route/route.ts';
import { registerLibrarySweep } from './native-maintenance.ts';
import { purgeExpiredLabelConsolidations } from './label-consolidation.ts';
import { purgeExpiredEntryAnnotationReviews } from './entry-annotation-correction.ts';
import { cutoverEntryIncarnationsPage } from './entry-incarnation-cutover.ts';

export const libraryWorkModule: WorkModule = {
  name: 'library',
  async register(context) {
    const { registerLibraryWork } = await import('./work.ts');
    const { registerShelfMaintenanceWork } = await import('./shelf-maintenance-runtime.ts');
    await registerShelfMaintenanceWork(context);
    registerLibraryWork(context);
    const { registerFollowCountWork } = await import('./follow-count-work.ts');
    await registerFollowCountWork(context);
    await registerLabelConsolidationRetention(context);
    await registerEntryAnnotationCorrectionRetention(context);
    await registerEntryIncarnationCutover(context);
    const { registerTypePreparationWork } = await import('./type-preparation-work.ts');
    await registerTypePreparationWork(context);
    const { registerMembersPreparationWork } = await import('./members-preparation-work.ts');
    await registerMembersPreparationWork(context);
    const { registerOwnerIndexWork } = await import('./owner-index-work.ts');
    await registerOwnerIndexWork(context);
    const { registerCollectionSourceWork } = await import('./collection-source-work.ts');
    await registerCollectionSourceWork(context);
    const { registerCollectionBulkWork } = await import('./collection-bulk-work.ts');
    await registerCollectionBulkWork(context);
  },
};

export const ENTRY_INCARNATION_CUTOVER_SWEEP_WORKFLOW = 'library.entryIncarnationCutoverSweep';
export const ENTRY_INCARNATION_CUTOVER_SCHEDULE = 'library.entryIncarnationCutover.every-10-minutes';
export const LABEL_CONSOLIDATION_RETENTION_SWEEP_WORKFLOW = 'library.labelConsolidationRetentionSweep';
export const LABEL_CONSOLIDATION_RETENTION_SCHEDULE = 'library.labelConsolidationRetention.every-10-minutes';
export const ENTRY_ANNOTATION_CORRECTION_RETENTION_SWEEP_WORKFLOW = 'library.entryAnnotationCorrectionRetentionSweep';
export const ENTRY_ANNOTATION_CORRECTION_RETENTION_SCHEDULE =
  'library.entryAnnotationCorrectionRetention.every-10-minutes';
type Frontier = { partition: number; after: string | null; selected?: number };

async function registerPartitionSweep(
  context: WorkContext,
  schedule: string,
  workflow: string,
  family: 'entry' | 'consolidation' | 'annotation',
  read: (partition: number, after: string | null) => Promise<{ next: string | null }>,
) {
  await registerLibrarySweep<Frontier>(context, {
    schedule,
    workflow,
    intervalMinutes: 10,
    start: () => ({ partition: 0, after: null }),
    onFailure({ selected }) {
      return selected !== undefined && selected + 1 < PARTITIONS ? { partition: selected + 1, after: null } : null;
    },
    async page(input) {
      delete input.selected;
      const next = await maintenancePartitionPage(
        context.pool,
        family,
        input.partition,
        input.after,
        (partition, after) => {
          // A failed home stays eligible next tick. Exhausted retries must not starve later homes.
          input.selected = partition;
          return read(partition, after);
        },
      );
      return next.nextPartition < PARTITIONS ? { partition: next.nextPartition, after: next.next } : null;
    },
  });
}

function registerEntryIncarnationCutover(context: WorkContext) {
  return registerPartitionSweep(
    context,
    ENTRY_INCARNATION_CUTOVER_SCHEDULE,
    ENTRY_INCARNATION_CUTOVER_SWEEP_WORKFLOW,
    'entry',
    (partition, after) => cutoverEntryIncarnationsPage(context, { partition, after, limit: 100 }),
  );
}

function registerLabelConsolidationRetention(context: WorkContext) {
  return registerPartitionSweep(
    context,
    LABEL_CONSOLIDATION_RETENTION_SCHEDULE,
    LABEL_CONSOLIDATION_RETENTION_SWEEP_WORKFLOW,
    'consolidation',
    (partition, after) => purgeExpiredLabelConsolidations(context, { partition, limit: 100, after }),
  );
}

function registerEntryAnnotationCorrectionRetention(context: WorkContext) {
  return registerPartitionSweep(
    context,
    ENTRY_ANNOTATION_CORRECTION_RETENTION_SCHEDULE,
    ENTRY_ANNOTATION_CORRECTION_RETENTION_SWEEP_WORKFLOW,
    'annotation',
    (partition, after) => purgeExpiredEntryAnnotationReviews(context, { partition, limit: 100, after }),
  );
}
