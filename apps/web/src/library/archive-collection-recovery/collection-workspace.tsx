import type { ReactNode } from 'react';
import { TransferSteps } from '../transfer-steps';
import { m } from '../../paraglide/messages.js';
import type { RecoveryCollection } from './contract';

type RecoveryWorkspaceStage =
  | 'upload'
  | 'collections'
  | 'occurrences'
  | 'review'
  | 'results'
  | 'conflict'
  | 'expired'
  | 'denied'
  | 'unavailable';

const steps = ['upload', 'collections', 'occurrences', 'review', 'results'] as const;

function stepFor(stage: RecoveryWorkspaceStage): (typeof steps)[number] {
  if (stage === 'conflict' || stage === 'expired' || stage === 'denied' || stage === 'unavailable') {
    return 'results';
  }
  return stage;
}

function stepLabel(step: (typeof steps)[number]) {
  switch (step) {
    case 'upload':
      return m.library_archive_recovery_step_upload();
    case 'collections':
      return m.library_archive_recovery_step_collection();
    case 'occurrences':
      return m.library_archive_recovery_step_occurrences();
    case 'review':
      return m.library_archive_recovery_step_review();
    case 'results':
      return m.library_archive_recovery_step_results();
  }
}

export function ArchiveCollectionWorkspace({
  routeHeading,
  stage,
  collection,
  primaryAction,
  children,
}: {
  routeHeading: ReactNode;
  stage: RecoveryWorkspaceStage;
  collection: RecoveryCollection | null;
  primaryAction?: ReactNode;
  children: ReactNode;
}) {
  const currentStep = stepFor(stage);

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-5xl gap-5 px-4 py-5 [overflow-wrap:anywhere] sm:py-7">
      <header className="grid min-w-0 gap-4">
        {routeHeading}
        <TransferSteps
          title={m.library_archive_recovery_steps()}
          labels={steps.map(stepLabel)}
          current={steps.indexOf(currentStep)}
        />
      </header>
      <div className="grid min-w-0 items-start gap-5">
        {collection || primaryAction ? (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 border-y py-4">
            {collection ? (
              <section
                className="grid min-w-0 flex-1 basis-72 gap-1"
                aria-label={m.library_archive_recovery_selected_label()}
              >
                <p className="text-xs font-medium text-muted-foreground">
                  {m.library_archive_recovery_selected_label()}
                </p>
                <p className="h-auto break-words font-medium">
                  {collection.title || m.library_archive_recovery_untitled()}
                </p>
                {collection.description ? (
                  <p className="h-auto whitespace-pre-wrap break-words text-sm">{collection.description}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  {m.library_archive_recovery_collection_members({ count: collection.memberCount })}
                  {' · '}
                  {collection.orderComplete
                    ? m.library_archive_recovery_order_available()
                    : m.library_archive_recovery_order_incomplete()}
                </p>
                <p className="text-sm">{m.library_archive_recovery_destination_private()}</p>
              </section>
            ) : null}
            {primaryAction ? <div className="grid gap-2">{primaryAction}</div> : null}
          </div>
        ) : null}

        <section className="grid min-w-0 gap-5" aria-label={stepLabel(currentStep)}>
          {children}
        </section>
      </div>
    </div>
  );
}
