import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { ownDraftNativeReader } from '../threads';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { HostedOutlineWindow } from './hosted-outline-window';
import type { HostedOwnedBook } from './hosted-contract';
import { hostedBookNative, hostedDraftPointNative, hostedPublicationPointNative } from './hosted-actions';
import { HostedDraftPicker } from './hosted-draft-picker';
import { manuscriptNative } from './manuscript-actions';
import { createPostDocumentPort } from './post-document-port';
import { HostedDraftPointVisit, type EditableHostedChapter } from './hosted-draft-points';
import { readDraftPointLocation } from './hosted-draft-point-location';
import { HostedPointOccurrence, HostedPointPin } from './hosted-draft-point-version-view';
import { HostedDraftPointConsent } from './hosted-draft-point-consent';
import { HostedDraftPointView } from './hosted-draft-point-view';
import { HostedPublicationPointVisit } from './hosted-publication-point';
import { HostedPublicationPointView } from './hosted-publication-point-view';
import { readPublicPointPin } from './hosted-publication-point-public';
import { admitPublicHostedRelease } from './hosted-release-reader-link-public';
import { hostedSourceConsentTransport } from './hosted-source-consent-actions';
import { HostedChapterStudio } from './hosted-chapter-studio';
import { hostedOwnerBookHref } from './hosted-inventory';
import { workbenchCopy } from './workbench-copy';

type Props = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
};
type Mounted = { props: Props; publication: boolean } & (
  | { kind: 'draft'; visit: HostedDraftPointVisit; owner: HostedOwnedBook }
  | { kind: 'publication'; visit: HostedPublicationPointVisit }
  | { kind: 'failed' }
);

/** Switching tasks is a departure: reread owner pointers and retire all private selections and effects. */
export function HostedDraftPointEntry(props: Props & { startPublication?: boolean }) {
  const { owner, source, accountId, csrfToken, locale } = props;
  const router = useRouter({ warn: false });
  const [overview] = useState(
    () => !!props.startPublication && owner.item.threadId === null && router?.state.location.hash === 'manuscript',
  );
  const [publication, setPublication] = useState(props.startPublication ?? false);
  const [retry, setRetry] = useState(0);
  const [mounted, setMounted] = useState<Mounted | null>(null);
  useEffect(() => {
    if (!source || !accountId || !csrfToken || owner.viewer.accountId !== accountId) return;
    const request = new AbortController();
    const origin = source.read();
    let draftVisit: HostedDraftPointVisit | undefined;
    let publicationVisit: HostedPublicationPointVisit | undefined;
    let picker: HostedDraftPicker | undefined;
    void (async () => {
      const fresh = await hostedDraftPointNative.readOwn(
        accountId,
        owner.item.catalogueId,
        request.signal,
        owner.viewer,
      );
      const now = source.read();
      if (request.signal.aborted || now.sourceId !== origin.sourceId || now.generation !== origin.generation) return;
      if (!fresh.ok) {
        setMounted({ props, publication, kind: 'failed' });
        return;
      }
      let posts: ReturnType<typeof createPostDocumentPort> | undefined;
      const documents = () =>
        (posts ??= createPostDocumentPort({
          projectId: owner.item.catalogueId,
          accountId,
          locale,
          source,
          csrfToken,
          isCurrent: () => draftVisit?.isCurrent() ?? publicationVisit?.isCurrent() ?? !request.signal.aborted,
          admitsPost: (postId) =>
            publicationVisit?.admitsPost(postId) ??
            (picker?.admitsPost(postId) || draftVisit?.admitsPost(postId) || false),
        }));
      if (publication) {
        publicationVisit = new HostedPublicationPointVisit({
          owner: fresh.value,
          manuscripts: manuscriptNative,
          source,
          locale,
          csrfToken,
          native: hostedPublicationPointNative,
          consent: hostedSourceConsentTransport,
          readVersion: (target, signal) =>
            documents().revision({ projectId: owner.item.catalogueId, document: target }, signal),
          admit: admitPublicHostedRelease,
        });
        setMounted({ props, publication, kind: 'publication', visit: publicationVisit });
        void publicationVisit.refresh();
      } else {
        picker = new HostedDraftPicker({
          viewer: owner.viewer,
          source,
          reader: ownDraftNativeReader,
          locale,
          isCurrent: () => draftVisit?.isCurrent() ?? true,
          readDocument: (postId, signal) => documents().open({ projectId: owner.item.catalogueId, postId }, signal),
        });
        draftVisit = new HostedDraftPointVisit({
          owner: fresh.value,
          manuscripts: manuscriptNative,
          source,
          locale,
          csrfToken,
          picker,
          native: hostedDraftPointNative,
          readLocation: (revisionId, occurrenceId, signal) =>
            readDraftPointLocation({
              data: { catalogueId: owner.item.catalogueId, revisionId, occurrenceId, expectedViewer: owner.viewer },
              signal,
            }),
          readVersion: (selection, signal) =>
            documents().revision({ projectId: owner.item.catalogueId, document: selection.revision.exact }, signal),
          readTarget: (target, signal) =>
            documents().revision({ projectId: owner.item.catalogueId, document: target }, signal),
          readDraft: (postId, signal) => documents().open({ projectId: owner.item.catalogueId, postId }, signal),
        });
        setMounted({ props, publication, kind: 'draft', visit: draftVisit, owner: fresh.value });
        const state = draftVisit.snapshot();
        if (state.kind === 'active') void state.outline.load();
      }
    })();
    return () => {
      request.abort();
      draftVisit?.dispose();
      publicationVisit?.dispose();
    };
  }, [owner, source, accountId, csrfToken, locale, publication, retry]);
  if (
    mounted &&
    mounted.publication === publication &&
    mounted.props.owner === owner &&
    mounted.props.source === source &&
    mounted.props.accountId === accountId &&
    mounted.props.csrfToken === csrfToken &&
    mounted.props.locale === locale
  ) {
    if (mounted.kind === 'publication')
      return (
        <AuthoringDepartureBoundary sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
          <HostedPublicationPointView
            visit={mounted.visit}
            startOverview={overview}
            reopenOverview={() => {
              setMounted(null);
              setRetry((value) => value + 1);
            }}
            locale={locale}
            readPublicPin={readPublicPointPin}
            onBack={() => setPublication(false)}
            preparationHref={`${hostedOwnerBookHref(owner.item, owner.viewer)}&prepare=1`}
          />
        </AuthoringDepartureBoundary>
      );
    if (mounted.kind === 'draft' && source && csrfToken)
      return (
        <HostedDraftPointWorkspace
          key={JSON.stringify([owner.item.catalogueId, owner.item.headRevisionId, owner.viewer, locale, retry])}
          visit={mounted.visit}
          owner={mounted.owner}
          source={source}
          csrfToken={csrfToken}
          locale={locale}
          onPublication={() => setPublication(true)}
        />
      );
    return (
      <div className="studio-workspace studio-stack" role="alert">
        <p>{m.studio_point_recovery({}, { locale })}</p>
        <div className="studio-action-row">
          <Button className="ui-control" type="button" onClick={() => setRetry((value) => value + 1)}>
            {m.studio_point_refresh({}, { locale })}
          </Button>
        </div>
      </div>
    );
  }
  return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
}

type ChangedChapter = Pick<EditableHostedChapter['item'], 'occurrenceId' | 'target'>;

function ChapterLocation({
  change,
  visit,
  outline,
  locale,
  moveId,
  onOpen,
}: {
  change: ChangedChapter;
  visit: HostedDraftPointVisit;
  outline: HostedOutlineWindow;
  locale: Locale;
  moveId: string | undefined;
  onOpen: ((occurrenceId: string, opener: HTMLButtonElement) => void) | undefined;
}) {
  const page = useSyncExternalStore(outline.subscribe, outline.snapshot, outline.snapshot);
  const [result, setResult] = useState<EditableHostedChapter['item'] | 'loading' | 'failed' | null>(null);
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setResult(null);
    return () => {
      request.current?.abort();
      request.current = null;
      visit.clearLocation();
    };
  }, [visit, page, change]);
  if (page.kind !== 'ready') return null;
  const locate = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    visit.clearLocation();
    setResult('loading');
    const item = await visit.locate(change, controller.signal).catch(() => null);
    if (controller.signal.aborted || !visit.isCurrent()) return;
    request.current = null;
    setResult(item ?? 'failed');
  };
  const options = { locale };
  return (
    <section className="studio-stack mx-auto w-full max-w-4xl px-4 pt-4" aria-busy={result === 'loading'}>
      <div className="studio-action-row">
        <Button className="ui-control" type="button" variant="outline" disabled={result === 'loading'} onClick={() => void locate()}>
          {m.arc_point_find_chapter({}, options)}
        </Button>
      </div>
      {result === 'failed' ? <p role="alert">{m.studio_draft_point_unavailable({}, options)}</p> : null}
      {result && typeof result === 'object' ? (
        <div className="studio-stack" aria-live="polite">
          <dl className="grid min-w-0 gap-2 break-all sm:grid-cols-[auto_minmax(0,1fr)]">
            <HostedPointOccurrence item={result} locale={locale} />
          </dl>
          <HostedPointPin item={result} locale={locale} />
          {onOpen ? (
            <div className="studio-action-row">
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                onClick={(event) => onOpen(result.occurrenceId, event.currentTarget)}
              >
                {m.studio_book_edit_chapter({ title: result.title }, options)}
              </Button>
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                aria-pressed={moveId === result.occurrenceId}
                onClick={() => visit.observe(result.occurrenceId, 'move')}
              >
                {m.studio_draft_point_use_move({ title: result.title }, options)}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function HostedDraftPointWorkspace({
  visit,
  owner,
  source,
  csrfToken,
  locale,
  onPublication,
}: {
  visit: HostedDraftPointVisit;
  owner: HostedOwnedBook;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  onPublication: () => void;
}) {
  const [selection, setSelection] = useState<{
    visit: HostedDraftPointVisit;
    chapter: EditableHostedChapter;
    action: 'edit' | 'permission';
  }>();
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const chapter = state.kind === 'active' && selection?.visit === visit ? selection.chapter : null;
  const [change, setChange] = useState<ChangedChapter | null>(null);
  const acknowledged = state.kind === 'active' && state.phase === 'acknowledged' ? state.intent?.request : null;
  useLayoutEffect(() => {
    if (!acknowledged) return;
    const { body } = acknowledged;
    const target =
      acknowledged.kind === 'update'
        ? acknowledged.body.target
        : acknowledged.kind === 'insert' && acknowledged.body.placement.kind === 'chapter'
          ? acknowledged.body.placement.target
          : null;
    setChange(target ? { occurrenceId: body.occurrenceId, target } : null);
  }, [acknowledged]);
  const draft = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLButtonElement | null>(null);
  const history = useMemo(
    () => ({
      native: hostedBookNative,
      accountId: owner.viewer.accountId,
      catalogueId: owner.item.catalogueId,
      isCurrent: visit.isCurrent,
    }),
    [owner.viewer.accountId, owner.item.catalogueId, visit],
  );
  useLayoutEffect(() => {
    if (chapter || !returnFocus.current) return;
    const target = returnFocus.current;
    returnFocus.current = null;
    if (visit.isCurrent()) (target.isConnected ? target : draft.current)?.focus();
  }, [chapter, visit]);
  const openChapter = (occurrenceId: string, opener: HTMLButtonElement, action: 'edit' | 'permission' = 'edit') => {
    const selected = visit.chapterForEditor(occurrenceId);
    if (!selected || (action === 'permission' && !('postId' in selected.item.target))) return;
    returnFocus.current = opener;
    setSelection({ visit, chapter: selected, action });
  };
  return (
    <>
      <div ref={draft} tabIndex={-1} hidden={chapter !== null} inert={chapter !== null}>
        {change && state.kind === 'active' && (state.phase === 'idle' || acknowledged) && !state.refreshing ? (
          <ChapterLocation
            change={change}
            visit={visit}
            outline={state.outline}
            locale={locale}
            moveId={state.choice.move?.item.occurrenceId}
            onOpen={acknowledged ? undefined : openChapter}
          />
        ) : null}
        <HostedDraftPointView
          visit={visit}
          locale={locale}
          onPublication={onPublication}
          history={history}
          onOpenChapter={openChapter}
          onOpenPermission={(occurrenceId, opener) => openChapter(occurrenceId, opener, 'permission')}
        />
      </div>
      {chapter && 'documentId' in chapter.item.target ? (
        <dl className="mx-auto grid w-full max-w-3xl gap-2 break-all text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <HostedPointOccurrence item={chapter.item} locale={locale} />
        </dl>
      ) : null}
      {chapter && selection?.action === 'permission' ? (
        <AuthoringDepartureBoundary sessionBound={false} navigationMessages={workbenchCopy[locale].departure}>
          <HostedDraftPointConsent
            chapter={chapter}
            outline={visit}
            owner={owner}
            source={source}
            csrfToken={csrfToken}
            locale={locale}
            onBack={() => setSelection(undefined)}
          />
        </AuthoringDepartureBoundary>
      ) : chapter ? (
        <HostedChapterStudio
          chapter={chapter}
          outline={visit}
          owner={owner}
          source={source}
          csrfToken={csrfToken}
          locale={locale}
          onBack={() => {
            const now = visit.snapshot();
            if (now.kind === 'active' && (now.phase === 'next-edit' || now.head !== chapter.revisionId)) {
              setChange({ occurrenceId: chapter.item.occurrenceId, target: chapter.item.target });
            }
            setSelection(undefined);
          }}
        />
      ) : null}
    </>
  );
}
