import { useCallback, useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { sameBookDocument, type BookDocument, type PublicationReview } from './contract';
import type { StudioController } from './controller';
import type { HostedOwnedBook } from './hosted-contract';
import { readPointVersion, type PointVersion } from './hosted-draft-point-version';
import { HostedPointVersion } from './hosted-draft-point-version-view';
import { ExactVersionDetails } from './revisions';

/** Mounted for one occurrence in one frozen review. Never substitute a draft head or a public edition. */
export function PublicationChapter({
  owner,
  controller,
  review,
  document,
}: {
  owner: HostedOwnedBook;
  controller: StudioController;
  review: PublicationReview;
  document: BookDocument;
}) {
  const locale = getLocale();
  const options = { locale };
  const [attempt, setAttempt] = useState(0);
  const [version, setVersion] = useState<PointVersion | null | 'failed'>(null);
  const current = useCallback(
    () => controller.current() && controller.snapshot().review === review,
    [controller, review],
  );

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    async function read() {
      if (!current()) return;
      const result =
        'postId' in document
          ? await controller.port.revision({ projectId: controller.input.projectId, document }, signal)
          : await readPointVersion(
              { owner, locale, manuscripts: (await import('./manuscript-actions')).manuscriptNative },
              document,
              undefined,
              signal,
            );
      if (!signal.aborted && current()) {
        setVersion(result.ok && sameBookDocument(document, result.value.exact) ? result.value : 'failed');
      }
    }
    void read().catch(() => {
      if (!signal.aborted && current()) setVersion('failed');
    });
    return () => request.abort();
  }, [attempt, controller, current, document, locale, owner]);

  if (!version) return <p role="status">{m.studio_book_history_exact_loading({}, options)}</p>;
  if (version === 'failed')
    return (
      <div className="studio-stack">
        <p role="alert">{m.studio_book_chapter_unavailable({}, options)}</p>
        <ExactVersionDetails exact={document} />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setVersion(null);
            setAttempt((value) => value + 1);
          }}
        >
          {m.own_drafts_retry({}, options)}
        </Button>
      </div>
    );
  return (
    <div className="studio-stack min-w-0 max-w-prose border-s ps-3 wrap-anywhere">
      <HostedPointVersion version={version} locale={locale} current={current} />
    </div>
  );
}
