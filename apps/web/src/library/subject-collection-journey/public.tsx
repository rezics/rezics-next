import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useConfirmedPlacements } from './confirmed';
import { ChevronDown } from 'lucide-react';
import { ContentItem } from '@rezics/ui/content-item';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { AccountRef } from '../account-ref';
import { collectionFindHref } from '../../subject/collection-return';
import { m } from '../../paraglide/messages.js';
import {
  collectionReadFailure,
  publicCountOf,
  replaceCollectionPage,
  type BoundCollectionPage,
  type ExactPublicCount,
  type PublicCollectionRow,
} from './model';
import {
  firstCollectionVisit,
  nextCollectionVisit,
  previousCollectionVisit,
  type SubjectCollectionVisit,
} from './visit';

const controlClass = 'ui-control min-w-0';

export type PublicCollectionsRead = {
  collections: PublicCollectionRow[] | null;
  next: string | null;
  count: ExactPublicCount;
  state: 'loaded' | 'expired' | 'closed' | 'unavailable';
};

export function PublicCollectionsPanel({
  inline = false,
  addedId = null,
  subjectId,
  locale,
  collections,
  next,
  count,
  current,
  readPage,
}: {
  inline?: boolean;
  addedId?: string | null;
  subjectId?: string;
  locale: string;
  collections: PublicCollectionRow[] | null;
  next: string | null;
  count: ExactPublicCount | undefined;
  current: () => boolean;
  readPage: (cursor?: string) => Promise<PublicCollectionsRead>;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const live = useRef(true);
  const version = useRef(0);
  const flight = useRef(false);
  const callbacks = useRef({ current, readPage });
  callbacks.current = { current, readPage };
  const [page, setPage] = useState<BoundCollectionPage<PublicCollectionRow>>(() =>
    replaceCollectionPage(
      undefined,
      collections ?? [],
      next,
      firstCollectionVisit(),
      count ?? publicCountOf(undefined),
    ),
  );
  const [issue, setIssue] = useState<'expired' | 'closed' | 'unavailable' | null>(
    collections === null ? 'unavailable' : null,
  );
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      version.current++;
    };
  }, []);
  const retained = (episode: number) => live.current && episode === version.current && callbacks.current.current();

  async function load(visit: SubjectCollectionVisit, focus: boolean) {
    if (flight.current || !retained(version.current)) return;
    flight.current = true;
    const episode = ++version.current;
    setBusy(true);
    setIssue(null);
    setPage((currentPage) => replaceCollectionPage(currentPage, [], null, visit, currentPage.count));
    try {
      const response = await callbacks.current.readPage(visit.cursor);
      if (!retained(episode)) return;
      if (response.state !== 'loaded' || response.collections === null) {
        setIssue(response.state === 'loaded' ? 'unavailable' : response.state);
        return;
      }
      setPage((currentPage) =>
        replaceCollectionPage(currentPage, response.collections ?? [], response.next, visit, response.count),
      );
      if (focus) heading.current?.focus();
    } catch (error) {
      if (retained(episode)) setIssue(collectionReadFailure(error));
    } finally {
      if (retained(episode)) {
        flight.current = false;
        setBusy(false);
      }
    }
  }

  const confirmed = useConfirmedPlacements(page.rows, addedId);
  const total = page.count ?? count ?? publicCountOf(undefined);
  const rows = issue ? [] : page.rows;
  const previous = previousCollectionVisit(page.visit);
  return (
    <details data-public-collections className="group/public relative">
      <NativeDisclosureSummary
        className={
          inline
            ? 'flex min-h-11 items-center justify-between gap-2 px-1 text-muted-foreground'
            : buttonVariants({ variant: 'outline', className: `${controlClass}` })
        }
      >
        {total.kind === 'exact'
          ? m.library_subject_public_collections({ count: total.value })
          : m.library_subject_public_collections_unknown()}
        {inline && <ChevronDown aria-hidden className="size-4 group-open/public:rotate-180" />}
      </NativeDisclosureSummary>
      <div
        className={
          inline
            ? 'mt-3 min-w-0 space-y-3 wrap-anywhere'
            : 'absolute end-0 z-20 mt-2 w-80 max-w-[90vw] space-y-3 rounded-xl border border-border bg-background p-4 shadow-xl'
        }
      >
        <h3 ref={heading} tabIndex={-1} className={inline ? 'sr-only focus:not-sr-only' : 'text-sm font-medium'}>
          {total.kind === 'exact'
            ? m.library_subject_public_collections({ count: total.value })
            : m.library_subject_public_collections_unknown()}
        </h3>
        {busy ? <p role="status">{m.library_subject_public_preparing()}</p> : null}
        {issue ? (
          <div role="alert" className="space-y-2 text-sm text-muted-foreground">
            <p>
              {issue === 'expired'
                ? m.library_subject_continuation_expired()
                : issue === 'closed'
                  ? m.library_subject_closed()
                  : m.library_subject_public_unavailable()}
            </p>
            <Button
              type="button"
              variant="outline"
              className={controlClass}
              disabled={busy}
              onClick={() => void load(firstCollectionVisit(), true)}
            >
              {m.library_subject_continuation_restart()}
            </Button>
          </div>
        ) : null}
        {!issue && !busy && rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {page.next
              ? m.library_subject_public_empty_page()
              : page.visit.page > 1
                ? m.library_subject_continuation_exhausted()
                : m.library_subject_no_public_collections()}
          </p>
        ) : null}
        {!issue && rows.length ? (
          <>
            <p className="text-sm text-muted-foreground">{m.library_subject_page_rows({ count: rows.length })}</p>
            <ul className="space-y-3">
              {rows.map((collection) => (
                <ContentItem
                  key={collection.id}
                  title={collection.title}
                  headingLevel={3}
                  href={collectionFindHref(locale, collection.id, subjectId ?? '')}
                  metadata={
                    <>
                      {collection.curator?.handle ? (
                        <a href={`/${encodeURIComponent(locale)}/@${encodeURIComponent(collection.curator.handle)}`}>
                          <AccountRef account={collection.curator} />
                        </a>
                      ) : (
                        <AccountRef account={collection.curator} />
                      )}
                      <span>
                        {confirmed.has(collection.id)
                          ? m.library_subject_chooser_included()
                          : m.library_subject_multiplicity({ count: collection.multiplicity })}
                      </span>
                    </>
                  }
                />
              ))}
            </ul>
          </>
        ) : null}
        {!issue ? (
          <div className="flex min-w-0 flex-wrap gap-2">
            {previous ? (
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={busy}
                onClick={() => void load(previous, true)}
              >
                {m.library_subject_continuation_previous()}
              </Button>
            ) : null}
            {page.visit.page > 1 ? (
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={busy}
                onClick={() => void load(firstCollectionVisit(), true)}
              >
                {m.library_subject_continuation_restart()}
              </Button>
            ) : null}
            {page.next ? (
              <Button
                type="button"
                variant="outline"
                className={controlClass}
                disabled={busy}
                onClick={() => void load(nextCollectionVisit(page.visit, page.next), true)}
              >
                {m.library_subject_continuation_next()}
              </Button>
            ) : null}
          </div>
        ) : null}
        {!issue && !busy && page.visit.page > 1 && !page.next && rows.length > 0 ? (
          <p role="status" className="text-sm text-muted-foreground">
            {m.library_subject_continuation_exhausted()}
          </p>
        ) : null}
      </div>
    </details>
  );
}
