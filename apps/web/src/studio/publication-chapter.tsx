import { useCallback, useEffect, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  sameBookDocument,
  type BookDocument,
  type BookStructure,
  type PublicationReview,
  type PublicationRecord,
} from './contract';
import { ShellPathLink } from '../shell/path-link';
import { manuscriptPlacementLink } from './book-toc';
import type { StudioController } from './controller';
import type { HostedOwnedBook } from './hosted-contract';
import { readPointVersion, type PointVersion } from './hosted-draft-point-version';
import { HostedPointVersion } from './hosted-draft-point-version-view';
import { bookReleaseCopy } from './book-release-copy';
import { ExactVersionDetails } from './revisions';

type Chapter = PublicationRecord['entries'][number];

export function releaseChapters(release: PublicationRecord | null) {
  return new Map(release?.entries.map((entry) => [entry.occurrenceId, entry]));
}

export function versionLabel(previous: Chapter | undefined, document: BookDocument) {
  const copy = bookReleaseCopy[getLocale()];
  return !previous ? copy.added : sameBookDocument(previous.document, document) ? copy.same : copy.replaces;
}

export function canCompare(previous: Chapter | undefined, document: BookDocument): previous is Chapter {
  return (
    !!previous &&
    'documentId' in previous.document &&
    'documentId' in document &&
    !sameBookDocument(previous.document, document)
  );
}

type ChapterProps = {
  owner: HostedOwnedBook;
  controller: StudioController;
  scope: PublicationReview | BookStructure;
  occurrenceId: string;
  manuscriptHref: string | undefined;
  document: BookDocument;
};

export function PublicationChapter({ previous, ...props }: ChapterProps & { previous?: Chapter | undefined }) {
  if (!canCompare(previous, props.document)) return <Version {...props} />;
  const outline = 'bookOutline' in props.scope ? props.scope.bookOutline : props.scope;
  const title = outline?.placements.find((entry) => entry.occurrenceId === props.occurrenceId)?.title;
  return (
    <div className="mt-3 grid min-w-0 gap-5 lg:grid-cols-2">
      <section className="min-w-0">
        <h5 className="mb-2 font-semibold">{m.studio_book_history_current_release()}</h5>
        {title !== previous.title ? <bdi className="block mb-2 wrap-anywhere">{previous.title}</bdi> : null}
        <Version {...props} document={previous.document} manuscriptHref={undefined} comparison="current" />
      </section>
      <section className="min-w-0">
        <h5 className="mb-2 font-semibold">
          {'bookOutline' in props.scope ? bookReleaseCopy[getLocale()].next : m.studio_book_outline_heading()}
        </h5>
        <Version {...props} comparison="next" />
      </section>
    </div>
  );
}

/** Mounted for one occurrence in one outline or frozen review. Never substitute a draft head or a public edition. */
function Version({
  comparison,
  owner,
  controller,
  scope,
  occurrenceId,
  manuscriptHref,
  document,
}: ChapterProps & { comparison?: 'current' | 'next' }) {
  const locale = getLocale();
  const options = { locale };
  const [attempt, setAttempt] = useState(0);
  const [version, setVersion] = useState<PointVersion | null | 'failed'>(null);
  const current = useCallback(() => {
    const state = controller.snapshot();
    return controller.current() && (state.review ?? state.structure) === scope;
  }, [controller, scope]);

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

  const outline = 'bookOutline' in scope ? scope.bookOutline : scope;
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
      <HostedPointVersion version={version} locale={locale} current={current} comparison={comparison} />
      {manuscriptHref && outline && 'documentId' in document ? (
        <div>
          <ShellPathLink
            className="studio-skip min-h-11 font-medium"
            {...manuscriptPlacementLink(manuscriptHref, occurrenceId, outline.revision)}
          >
            {m.studio_release_edit_draft({}, options)}
          </ShellPathLink>
          <p className="studio-help">{m.studio_release_edit_help({}, options)}</p>
        </div>
      ) : null}
    </div>
  );
}
