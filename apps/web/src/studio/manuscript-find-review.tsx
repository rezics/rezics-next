import { Button } from '@rezics/ui/shadcn/button';
import { ArrowRight, Focus } from 'lucide-react';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { EditorEditPositionRestorer } from '@rezics/editor';
import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { sameHostedTarget } from './hosted-contract';
import type { ManuscriptView } from './manuscript-contract';
import type { ManuscriptEditorVisit } from './manuscript-editor-visit';
import type { DraftResults } from './manuscript-find';
import { keepAndAdvance, resumeReview } from './manuscript-find-pass';
import { passCopy } from './manuscript-find-pass-copy';

export type ReviewRoute = {
  page: DraftResults;
  move: (pending: DraftResults, open: boolean) => void;
};

export function useDraftReview(
  route: ReviewRoute | undefined,
  locale: Locale,
  visit: ManuscriptEditorVisit,
  state: ReturnType<ManuscriptEditorVisit['snapshot']>,
  restore: RefObject<EditorEditPositionRestorer | null>,
) {
  const { saved, dirty, snapshot, uploading, phase, error } = state;
  const hit = route?.page.hits[0];
  const original = useRef<ManuscriptView | null>(null);
  useLayoutEffect(() => {
    if (saved && hit && sameHostedTarget(saved, hit.item)) original.current = saved;
  }, [hit, saved]);
  if (
    !route ||
    !hit ||
    !saved ||
    saved.documentId !== hit.item.documentId ||
    saved.catalogueId !== hit.item.catalogueId ||
    saved.revisionId !== saved.headRevisionId ||
    error?.kind === 'stale' ||
    phase === 'failed-read'
  )
    return;
  const { page, move } = route;

  const copy = passCopy[locale];
  const changed = !sameHostedTarget(saved, hit.item);
  const resume = () => resumeReview(page, saved, original.current);
  const ready = phase === 'editing' && !dirty && !uploading && snapshot === 'ready' && !error;
  const live = () => ready && visit.isCurrent() && visit.snapshot() === state;
  return {
    resume,
    controls: (
      <div className="order-last flex min-w-0 basis-full flex-wrap items-center gap-x-2 gap-y-1 border-t pt-1 text-sm">
        <span role="status" className="me-auto min-w-0 flex-1 basis-24 wrap-anywhere">
          <bdi title={page.query} className="inline-block max-w-48 truncate align-bottom font-semibold">
            {page.query}
          </bdi>
          <span className="text-muted-foreground">
            {' '}
            · {copy.kept} {page.review!.kept.toLocaleString(locale)}
          </span>
        </span>
        {dirty ? (
          <span className="studio-help">{copy.save}</span>
        ) : (
          <>
            {!changed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ui-control-sm"
                disabled={!ready}
                onClick={() => {
                  if (live()) restore.current?.(hit.passage);
                }}
              >
                <Focus />
                {m.study_reveal({}, { locale })}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ui-control-sm"
              disabled={!ready}
              onClick={() => {
                if (!live()) return;
                if (changed) move(resume(), true);
                else if (restore.current?.(hit.passage) && live()) move(keepAndAdvance(page, saved), true);
              }}
            >
              {changed ? copy.resume : copy.keep}
              <ArrowRight className="rtl:rotate-180" />
            </Button>
          </>
        )}
        {(page.review?.restarted || (changed && !state.acknowledged)) && (
          <span role="status" className="studio-help basis-full">
            {copy.changed}
          </span>
        )}
      </div>
    ),
  };
}
