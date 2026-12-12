import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { m } from '../paraglide/messages.js';
import { sameHostedTarget, type HostedOwnedBook } from './hosted-contract';
import type { EditableHostedChapter, HostedDraftPointVisit } from './hosted-draft-points';
import { ManuscriptEditor, ManuscriptEnded } from './manuscript-editor';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptList, type ChapterReturn } from './manuscript-editor-history';
import { manuscriptReaderCurrent, type ManuscriptBinding, type ManuscriptSelection } from './manuscript-editor-visit';
import { initialVersionNavigation } from './version-navigation';
import { workbenchCopy } from './workbench-copy';
import './studio.css';

type BookProps = Omit<ManuscriptBinding, 'viewer'> & { owner: HostedOwnedBook };
type PointProps = BookProps & { chapter: EditableHostedChapter; outline: HostedDraftPointVisit; onBack: () => void };

export function ManuscriptCreateBook(props: ManuscriptBinding) {
  return <ManuscriptWorkspace {...props} />;
}

export function ManuscriptBookTools({ owner, ...props }: BookProps) {
  if (owner.item.threadId !== null) return null;
  return <ManuscriptWorkspace {...props} viewer={owner.viewer} owner={owner} />;
}

export function ManuscriptChapterEditor({ owner, chapter, outline, onBack, ...props }: PointProps) {
  const state = useSyncExternalStore(outline.subscribe, outline.snapshot, outline.snapshot);
  const target = chapter.item.target;
  const [returning, setReturning] = useState(false);
  const connected = useRef(false);
  useLayoutEffect(() => {
    connected.current = true;
    return () => {
      connected.current = false;
    };
  }, [outline, chapter]);
  const current = useCallback(() => {
    const observed = outline.chapterForEditor(chapter.item.occurrenceId);
    return Boolean(
      outline.isCurrent() &&
      observed &&
      observed.revisionId === chapter.revisionId &&
      observed.item.title === chapter.item.title &&
      sameHostedTarget(observed.item.target, target),
    );
  }, [chapter, outline, target]);
  const selection = useMemo<ManuscriptSelection | null>(
    () =>
      'documentId' in target &&
      target.catalogueId === owner.item.catalogueId &&
      target.documentId !== target.catalogueId
        ? {
            kind: 'chapter',
            catalogueId: target.catalogueId,
            documentId: target.documentId,
            placement: {
              occurrenceId: chapter.item.occurrenceId,
              title: chapter.item.title,
              revisionId: chapter.revisionId,
              target,
            },
          }
        : null,
    [chapter, owner.item.catalogueId, target],
  );
  if (returning) return <p role="status">{m.studio_draft_point_loading({}, { locale: props.locale })}</p>;
  if (
    owner.item.threadId !== null ||
    !selection ||
    state.kind !== 'active' ||
    state.outlineAddress.catalogueId !== owner.item.catalogueId ||
    !current()
  )
    return <ManuscriptEnded locale={props.locale} />;
  return (
    <ManuscriptWorkspace
      {...props}
      viewer={owner.viewer}
      owner={owner}
      point={{
        selection,
        current,
        back: async (refresh) => {
          if (!current()) return;
          if (refresh) {
            setReturning(true);
            await outline.refresh();
          }
          if (connected.current && outline.isCurrent()) onBack();
        },
      }}
    />
  );
}

type WorkspaceProps = ManuscriptBinding & {
  owner?: HostedOwnedBook;
  point?: { selection: ManuscriptSelection; current: () => boolean; back: (refresh: boolean) => void };
};

function ManuscriptWorkspace(props: WorkspaceProps) {
  const { owner, viewer, source, locale, point } = props;
  const key = JSON.stringify([
    owner?.item.catalogueId,
    viewer.accountId,
    viewer.authnEpoch,
    source.id,
    locale,
    point?.selection,
  ]);
  return (
    <AuthoringDepartureBoundary key={key} sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
      <ManuscriptTools {...props} />
    </AuthoringDepartureBoundary>
  );
}

/** Only open a private chapter list or a document when the author chooses that task. */
function ManuscriptTools({ owner, point, ...props }: WorkspaceProps) {
  const [binding] = useState<ManuscriptBinding>(props);
  const { locale, source } = binding;
  const copy = manuscriptCopy[locale];
  const [current] = useState(() => manuscriptReaderCurrent(binding));
  const [ended, setEnded] = useState(false);
  const denied = useCallback(() => setEnded(true), []);
  const [listing, setListing] = useState<{ returnTo?: ChapterReturn }>();
  const [selection, setSelection] = useState<ManuscriptSelection>();
  const start = useRef<HTMLButtonElement>(null);
  const opening = useRef<HTMLButtonElement>(null);
  const returning = useRef<ManuscriptSelection['kind'] | null>(null);
  const alive = useSyncExternalStore(source.subscribe, current, current);
  useLayoutEffect(() => {
    if (!selection && returning.current) {
      const trigger = returning.current === 'opening' ? opening : start;
      returning.current = null;
      trigger.current?.focus();
    }
  }, [selection]);
  if (!alive || ended || source !== props.source || binding.csrfToken !== props.csrfToken)
    return <ManuscriptEnded locale={locale} />;
  const active = point?.selection ?? selection;
  const options = { locale };
  return (
    <section className="studio-workspace studio-stack border-b py-4" aria-label={copy.manuscript}>
      {active ? (
        <ManuscriptEditor
          binding={binding}
          owner={owner}
          selection={active}
          current={point?.current ?? current}
          onBack={
            point?.back ??
            ((refresh: boolean, revisionId?: string) => {
              if (!current()) return;
              const row = listing?.returnTo;
              if (!row) returning.current = active.kind;
              // Chapter drafts are ordered by last update. A new head can precede the old page.
              else if (refresh || (revisionId && revisionId !== row.revisionId))
                setListing({ returnTo: { ...row, navigation: initialVersionNavigation() } });
              setSelection(undefined);
            })
          }
        />
      ) : owner ? (
        <>
          <h2>{copy.manuscript}</h2>
          <div className="studio-action-row">
            <Button
              className="ui-control"
              type="button"
              ref={start}
              onClick={() => {
                setListing(undefined);
                setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId });
              }}
            >
              {copy.newChapter}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              aria-expanded={Boolean(listing)}
              onClick={() => setListing(listing ? undefined : {})}
            >
              {copy.chapters}
            </Button>
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              ref={opening}
              onClick={() => {
                setListing(undefined);
                setSelection({ kind: 'opening', catalogueId: owner.item.catalogueId });
              }}
            >
              {copy.opening}
            </Button>
          </div>
          {listing ? (
            <ManuscriptList
              kind="chapters"
              catalogueId={owner.item.catalogueId}
              binding={binding}
              current={current}
              denied={denied}
              returnTo={listing.returnTo}
              open={(row) => {
                if (!current()) return;
                setListing({ returnTo: row });
                setSelection({ kind: 'chapter', catalogueId: owner.item.catalogueId, documentId: row.documentId });
              }}
            />
          ) : null}
        </>
      ) : (
        <div className="studio-action-row">
          <Button className="ui-control" type="button" ref={start} onClick={() => setSelection({ kind: 'create' })}>
            {copy.newBook}
          </Button>
          <p className="studio-help">{m.studio_workspace_private_help({}, options)}</p>
        </div>
      )}
    </section>
  );
}
