import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { ownDraftNativeReader } from '../threads';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { HostedOwnedBook } from './hosted-contract';
import { hostedBookNative, hostedDraftPointNative, hostedPublicationPointNative } from './hosted-actions';
import { HostedDraftPicker } from './hosted-draft-picker';
import { manuscriptNative } from './manuscript-actions';
import { createPostDocumentPort } from './post-document-port';
import { HostedDraftPointVisit, type EditableHostedChapter } from './hosted-draft-points';
import { HostedPointOccurrence } from './hosted-draft-point-version-view';
import { HostedDraftPointView } from './hosted-draft-point-view';
import { HostedPublicationPointVisit } from './hosted-publication-point';
import { HostedPublicationPointView } from './hosted-publication-point-view';
import { admitPublicHostedRelease } from './hosted-release-reader-link-public';
import { hostedSourceConsentTransport } from './hosted-source-consent-actions';
import { HostedChapterStudio } from './hosted-chapter-studio';
import { hostedOwnerBookHref } from './hosted-inventory';
import type { NarrataChoiceBinding } from './narrata-choice';

type Props = {
  owner: HostedOwnedBook;
  source: HistoricalReaderSource | null;
  accountId: string | null | undefined;
  csrfToken: string | null;
  locale: Locale;
  narrataChoices?: (chapter: EditableHostedChapter) => NarrataChoiceBinding | undefined;
};
type Mounted = { props: Props; publication: boolean } & (
  | { kind: 'draft'; visit: HostedDraftPointVisit; owner: HostedOwnedBook }
  | { kind: 'publication'; visit: HostedPublicationPointVisit }
  | { kind: 'failed' }
);

/** Switching tasks is a departure: reread owner pointers and retire all private selections and effects. */
export function HostedDraftPointEntry(props: Props) {
  const { owner, source, accountId, csrfToken, locale } = props;
  const [publication, setPublication] = useState(false);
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
        <HostedPublicationPointView
          visit={mounted.visit}
          locale={locale}
          onBack={() => setPublication(false)}
          preparationHref={`${hostedOwnerBookHref(owner.item, owner.viewer)}&prepare=1`}
        />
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
          narrataChoices={props.narrataChoices}
        />
      );
    return (
      <div className="studio-workspace studio-stack" role="alert">
        <p>{m.studio_point_recovery({}, { locale })}</p>
        <div className="studio-action-row">
          <Button type="button" onClick={() => setRetry((value) => value + 1)}>
            {m.studio_point_refresh({}, { locale })}
          </Button>
        </div>
      </div>
    );
  }
  return <p role="status">{m.studio_draft_point_loading({}, { locale })}</p>;
}

function HostedDraftPointWorkspace({
  visit,
  owner,
  source,
  csrfToken,
  locale,
  onPublication,
  narrataChoices,
}: {
  visit: HostedDraftPointVisit;
  owner: HostedOwnedBook;
  source: HistoricalReaderSource;
  csrfToken: string;
  locale: Locale;
  onPublication: () => void;
  narrataChoices: Props['narrataChoices'];
}) {
  const [selection, setSelection] = useState<{ visit: HostedDraftPointVisit; chapter: EditableHostedChapter }>();
  const current = useSyncExternalStore(visit.subscribe, visit.isCurrent, visit.isCurrent);
  const chapter = current && selection?.visit === visit ? selection.chapter : null;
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
  return (
    <>
      <div ref={draft} tabIndex={-1} hidden={chapter !== null} inert={chapter !== null}>
        <HostedDraftPointView
          visit={visit}
          locale={locale}
          onPublication={onPublication}
          history={history}
          onOpenChapter={(occurrenceId, opener) => {
            const selected = visit.chapterForEditor(occurrenceId);
            if (!selected) return;
            returnFocus.current = opener;
            setSelection({ visit, chapter: selected });
          }}
        />
      </div>
      {chapter && 'documentId' in chapter.item.target ? (
        <dl className="mx-auto grid w-full max-w-3xl gap-2 break-all text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
          <HostedPointOccurrence item={chapter.item} locale={locale} />
        </dl>
      ) : null}
      {chapter ? (
        <HostedChapterStudio
          chapter={chapter}
          outline={visit}
          owner={owner}
          source={source}
          csrfToken={csrfToken}
          locale={locale}
          narrataChoices={'postId' in chapter.item.target ? narrataChoices?.(chapter) : undefined}
          onBack={() => setSelection(undefined)}
        />
      ) : null}
    </>
  );
}
