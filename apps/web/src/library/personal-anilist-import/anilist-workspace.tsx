import { ImportPageContent } from '../personal-list-import/catalogue-target';
import type { ReactNode, Ref } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { ImportJourney } from '../personal-list-import/presentation';
import type { AniListCompleteness } from './contract';
import type { AniListStage } from './controller';
import { aniListWrapperLabel } from './meaning';

/** Local presentation frame for the mounted, private AniList import journey. */
export function AniListWorkspace({
  upload,
  stage,
  allowSourceChange,
  focusRef,
  completeness,
  primaryAction,
  secondaryActions,
  children,
}: {
  upload?: string | null | undefined;
  stage: AniListStage;
  allowSourceChange: boolean;
  focusRef: Ref<HTMLDivElement>;
  completeness: AniListCompleteness | null;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ImportPageContent upload={upload} className="mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-5 sm:py-6">
      <header className="min-w-0 space-y-4">
        <div
          ref={focusRef}
          tabIndex={-1}
          className="space-y-4 scroll-mt-20 focus-visible:outline-2 focus-visible:outline-ring"
        >
          <PageHeading>{m.library_anilist_title()}</PageHeading>
          <ImportJourney stage={stage} allowSourceChange={allowSourceChange} />
        </div>
        {completeness ? (
          <div className="min-w-0 space-y-1 border-t pt-4 text-sm" data-anilist-upload-scope>
            <p className="text-muted-foreground">
              {aniListWrapperLabel(completeness)}
              {completeness.hasNextChunk ? ` · ${m.library_anilist_completeness_chunk()}` : ''}
            </p>
            <p className="text-muted-foreground">
              {completeness.hasNextChunk ? m.library_anilist_slice() : m.library_anilist_not_complete()}
            </p>
          </div>
        ) : null}
      </header>

      {children}

      {primaryAction ? (
        <div
          className="flex flex-col items-start gap-3 border-t pt-5 sm:flex-row sm:items-center"
          data-anilist-primary-action
        >
          {primaryAction}
        </div>
      ) : null}
      {secondaryActions ? (
        <div className="flex flex-wrap items-center gap-2 border-t pt-4" data-anilist-secondary-actions>
          {secondaryActions}
        </div>
      ) : null}
    </ImportPageContent>
  );
}
