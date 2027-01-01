import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { VersionPages } from './version-pages';
import { bylineCopy } from './manuscript-byline-copy';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { HistoryScene, type HistorySceneHost } from './history-scene-view';
import { HistoryFind } from './history-find';
import { historyFindCopy } from './history-find-copy';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { ArrowLeft, Eye, Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ResourceDetails } from '../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { StudioFailure } from './contract';
import { sameHostedTarget, type HostedDocumentTarget } from './hosted-contract';
import { previewStudioExtension, StudioDraftPreview } from './draft-preview';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptPage, ManuscriptView } from './manuscript-contract';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { useManuscriptImages } from './manuscript-editor-media';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import { ManuscriptComparison } from './manuscript-editor-comparison';
import type { DraftReturn } from './manuscript-find';
import { findCopy } from './manuscript-find-copy';
import { ManuscriptFind } from './manuscript-find-view';
import { ManuscriptFilter, matchingTitles } from './manuscript-filter';
import { manuscriptCopy } from './manuscript-editor-copy';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';

type Context = {
  binding: Pick<ManuscriptBinding, 'viewer' | 'locale'>;
  current: () => boolean;
  denied: () => void;
};
export type ChapterReturn = {
  navigation: VersionNavigation;
  documentId: string;
  revisionId: string;
  filter?: string;
  find?: DraftReturn;
};
type Listing = Context & { catalogueId: string } & (
    | {
        kind: 'chapters';
        standalone: boolean;
        returnTo?: ChapterReturn | undefined;
        open: (row: ChapterReturn) => void;
      }
    | {
        kind: 'history';
        heading: 'h2' | 'h3';
        documentId: string;
        pinned?: HostedDocumentTarget | undefined;
        inspectPinned?: boolean;
        head: ManuscriptView;
        stale: boolean;
        observeHistoryHead: (head: ManuscriptView, revisionId: string) => void;
        copyVersion: (view: ManuscriptView) => void;
        copyBlocked: string | undefined;
        scene?: HistorySceneHost | undefined;
      }
  );

export function ManuscriptVersions({
  head,
  source,
  locale,
}: {
  head: ManuscriptView;
  source: ManuscriptView;
  locale: ManuscriptBinding['locale'];
}) {
  return (
    <div className="studio-stack">
      <dl className="grid min-w-0 gap-1 wrap-anywhere text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
        <dt>{m.studio_revision_current({}, { locale })}</dt>
        <dd>{head.title}</dd>
        <dt>{m.studio_revision_selected({}, { locale })}</dt>
        <dd>{source.title}</dd>
      </dl>
      <NativeDisclosure label={m.studio_revision_exact({}, { locale })}>
        <dl className="grid min-w-0 gap-1 wrap-anywhere text-sm sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-x-3">
          <IdentifierDetail label={m.studio_revision_current({}, { locale })} value={head.revisionId} />
          <IdentifierDetail label={m.studio_revision_selected({}, { locale })} value={source.revisionId} />
        </dl>
      </NativeDisclosure>
    </div>
  );
}

export function ManuscriptReadOnly({
  binding,
  current,
  view,
  showSubjects = true,
}: Pick<Context, 'binding' | 'current'> & { view: ManuscriptView; showSubjects?: boolean }) {
  const renderImage = useManuscriptImages(binding, view, current);
  const options = { locale: binding.locale };
  return (
    <article className="studio-stack wrap-anywhere">
      <h3 className="text-2xl leading-tight sm:text-3xl">{view.title}</h3>
      {view.catalogueId === view.documentId && (
        <p className="studio-action-row">
          {bylineCopy[binding.locale].byline} ·{' '}
          <bdi>{view.byline?.label ?? view.accountLabel ?? bylineCopy[binding.locale].account}</bdi>
          {view.byline && (
            <ResourceIdentifier label={view.byline.label} value={view.byline.subjectId} locale={binding.locale} />
          )}
        </p>
      )}
      <DocumentBody
        renderExtension={previewStudioExtension}
        document={view.body}
        locale={binding.locale}
        renderImage={renderImage}
        visitKey={view.revisionId}
      />
      <dl className="grid min-w-0 gap-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{m.own_drafts_licence({}, options)}</dt>
        <dd>{view.licence === 'LicenseRef-rezics-terms' ? manuscriptCopy[binding.locale].terms : view.licence}</dd>
        {showSubjects && view.subjectIds.length ? (
          <>
            <dt>{m.own_drafts_subjects({}, options)}</dt>
            <dd className="min-w-0">
              <ManuscriptSubjects
                key={view.revisionId}
                subjectIds={view.subjectIds}
                locale={binding.locale}
                current={current}
              />
            </dd>
          </>
        ) : null}
      </dl>
      <ResourceDetails
        label={m.studio_revision_exact({}, options)}
        key={view.revisionId}
        locale={options.locale}
        className="studio-technical"
      >
        <dl>
          <dt>{m.own_drafts_licence({}, options)}</dt>
          <dd>{view.licence}</dd>
          <IdentifierDetail label={m.studio_revision_id({}, options)} value={view.revisionId} />
          <dt>{m.studio_root_append_digest({}, options)}</dt>
          <dd>{view.sha256}</dd>
          {view.subjectIds.map((id, index) => (
            <IdentifierDetail
              key={id}
              label={m.arc_author_subject_number({ number: (index + 1).toLocaleString(binding.locale) }, options)}
              value={id}
              locale={binding.locale}
            />
          ))}
        </dl>
      </ResourceDetails>
    </article>
  );
}

/** Each request belongs to one list or one exact read. A historical body never becomes the edit baseline. */
export function ManuscriptList(props: Listing) {
  const { binding, catalogueId, current, denied } = props;
  const { locale, viewer } = binding;
  const options = { locale };
  const copy = manuscriptCopy[locale];
  const documentId = props.kind === 'history' ? props.documentId : undefined;
  const head = props.kind === 'history' ? props.head : undefined;
  const stale = props.kind === 'history' && props.stale;
  const observeHistoryHead = props.kind === 'history' ? props.observeHistoryHead : undefined;
  const [page, setPage] = useState<ManuscriptPage & { navigation: VersionNavigation }>();
  const [find, setFind] = useState(props.kind === 'chapters' ? props.returnTo?.find : undefined);
  const findButton = useRef<HTMLButtonElement>(null);
  const [filter, setFilter] = useState(props.kind === 'chapters' ? (props.returnTo?.filter ?? '') : '');
  const visible = matchingTitles(page?.items ?? [], filter, locale);
  const [exact, setExact] = useState<ManuscriptView>();
  const [historyQuery, setHistoryQuery] = useState<string>();
  const [scan, setScan] = useState<{ remaining: number; checked?: ManuscriptPage }>();
  const canFindEarlier =
    props.kind === 'history' &&
    !!props.scene &&
    !stale &&
    props.head.authorId === viewer.accountId &&
    props.head.catalogueId === catalogueId &&
    props.head.documentId === documentId &&
    documentId !== catalogueId &&
    props.head.visibility === 'draft' &&
    props.head.headRevisionId === props.head.revisionId;
  const searchingHistory = canFindEarlier && historyQuery !== undefined;
  const earlier = canFindEarlier ? page?.items.filter((row) => row.revisionId !== head?.revisionId) : undefined;
  const [request, setRequest] = useState<{
    navigation: VersionNavigation;
    target?: HostedDocumentTarget;
    focusChapter?: string;
  }>(() =>
    props.kind === 'chapters' && props.returnTo
      ? { navigation: props.returnTo.navigation, focusChapter: props.returnTo.documentId }
      : {
          navigation: initialVersionNavigation(),
          ...(props.kind === 'history' &&
          props.inspectPinned &&
          props.pinned &&
          props.pinned.catalogueId === catalogueId &&
          props.pinned.documentId === documentId
            ? { target: props.pinned }
            : {}),
        },
  );
  const [loading, setLoading] = useState(!find);
  const returningToList = useRef(false);
  const [error, setError] = useState<StudioFailure>();
  const chapterButton = useRef<HTMLButtonElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const previewRead = useRef<AbortController | null>(null);
  const { navigation } = request;
  const cursor = navigation.staged ? navigation.staged.cursor : navigation.cursor;
  useLoadingFeedback(loading, page ? 'activity' : 'cover');
  useEffect(() => {
    if (documentId && current()) heading.current?.focus();
  }, [documentId, current]);
  useEffect(() => {
    if (!current() || find) return;
    const { target } = request;
    const controller = new AbortController();
    if (!documentId && target) previewRead.current = controller;
    const { signal } = controller;
    const active = () => !signal.aborted && current();
    const fail = (failure: StudioFailure) => {
      if (!active()) return;
      if (failure.kind === 'denied' || failure.kind === 'withdrawn') return denied();
      setError(failure);
      if (!target || (documentId && failure.kind === 'unavailable')) setPage(undefined);
    };
    const address = { catalogueId, expectedViewer: viewer, locale };
    async function load() {
      if (target) {
        const result = await manuscriptNative.readDocument(
          { ...address, documentId: target.documentId, revisionId: target.revisionId },
          signal,
        );
        if (!active()) return;
        if (!result.ok) return fail(result.error);
        if (result.value.authorId !== viewer.accountId || !sameHostedTarget(result.value, target)) return denied();
        if (head) observeHistoryHead?.(head, result.value.headRevisionId);
        setExact(result.value);
        return;
      }
      const result = documentId
        ? await manuscriptNative.listRevisions({ ...address, documentId, cursor }, signal)
        : await manuscriptNative.listDocuments({ ...address, cursor }, signal);
      if (!active()) return;
      if (!result.ok) return fail(result.error);
      if (
        result.value.items.some(
          (row) =>
            row.catalogueId !== catalogueId ||
            (documentId ? row.documentId !== documentId : row.documentId === catalogueId),
        )
      )
        return denied();
      if (request.focusChapter) {
        const focused = result.value.items.find((item) => item.documentId === request.focusChapter);
        if (focused) setFilter((value) => (matchingTitles([focused], value, locale).length ? value : ''));
      }
      setPage({
        ...result.value,
        navigation: navigation.staged
          ? admitVersionAddress(navigation, navigation.staged)
          : { ...navigation, admitted: true },
      });
    }
    void load()
      .catch(() => fail({ kind: 'unavailable', message: '' }))
      .finally(() => {
        if (active()) setLoading(false);
      });
    return () => controller.abort();
  }, [
    find,
    request,
    navigation,
    cursor,
    catalogueId,
    documentId,
    viewer,
    locale,
    current,
    denied,
    head,
    observeHistoryHead,
  ]);
  useEffect(() => {
    if (documentId) {
      if (exact) preview.current?.focus();
      return;
    }
    if (loading || !request.target || !current()) return;
    const focused = document.activeElement;
    if (focused !== document.body && focused !== opener.current && focused?.isConnected) return;
    const panel = exact ? preview.current : notice.current;
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView?.({ block: 'start' });
  }, [exact, documentId, loading, request, current]);

  const expired = !request.target && cursor !== null && error?.kind === 'stale';
  const missing = page && request.focusChapter && !page.items.some((item) => item.documentId === request.focusChapter);
  useEffect(() => {
    if (loading || !current() || request.target) return;
    if (returningToList.current) {
      returningToList.current = false;
      findButton.current?.focus();
      return;
    }
    if (!documentId && request.navigation.staged && !request.focusChapter && !expired) {
      const destination = notice.current ?? list.current;
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView?.({ block: 'start' });
      return;
    }
    if (!request.focusChapter && !expired) return;
    (chapterButton.current ?? notice.current)?.focus();
  }, [loading, request, expired, current]);

  function load(next: typeof request) {
    if (!current() || loading) return;
    setLoading(true);
    if (!next.target) {
      opener.current = null;
      setPage(undefined);
    }
    setError(undefined);
    setExact(undefined);
    setRequest(next);
  }
  function move(movement: VersionMovement) {
    if (!page && movement !== 'first') return;
    const from = page?.navigation ?? navigation;
    const staged = versionAddress(from, movement, page?.nextCursor ?? null);
    if (!staged) return;
    const focusChapter = movement === 'first' && (error || missing) && request.focusChapter;
    load({ navigation: { ...from, staged }, ...(focusChapter ? { focusChapter } : {}) });
  }
  const advance = Boolean(
    searchingHistory &&
    scan &&
    scan.remaining > 0 &&
    !exact &&
    !loading &&
    !error &&
    page &&
    versionAddress(page.navigation, 'next', page.nextCursor) &&
    (!earlier?.length || scan.checked === page),
  );
  useVisibleRead(page, advance ? 150 : null, () => {
    if (!advance || !scan || !current()) return;
    setScan({ remaining: scan.remaining - 1 });
    move('next');
  });
  function inspect(target: HostedDocumentTarget, button: HTMLButtonElement) {
    if (target.catalogueId !== catalogueId) return;
    // A draft list can inspect only one of its own admitted rows. History may also read the outline pin.
    if (documentId ? target.documentId !== documentId : !page?.items.some((item) => item === target)) return;
    opener.current = button;
    load({ navigation: page?.navigation ?? navigation, target });
  }
  const chapterPreview = !documentId && request.target;
  const chapterImage = useManuscriptImages(binding, chapterPreview ? (exact ?? null) : null, current);
  function closeChapterPreview() {
    previewRead.current?.abort();
    setLoading(false);
    setExact(undefined);
    setError(undefined);
  }
  function closeInspection() {
    // An unavailable exact read clears the headers. Retrying only restores the selected body.
    if (!page) {
      heading.current?.focus();
      load({ navigation });
      return;
    }
    setExact(undefined);
    const button = opener.current;
    if (searchingHistory)
      requestAnimationFrame(() => {
        if (current() && document.activeElement === document.body) button?.focus();
      });
    else button?.focus();
  }
  const listId = useId();
  if (find && props.kind === 'chapters')
    return (
      <ManuscriptFind
        binding={binding}
        catalogueId={catalogueId}
        current={current}
        denied={denied}
        resume={find}
        close={() => {
          setFind(undefined);
          load({ navigation: page?.navigation ?? navigation });
          returningToList.current = true;
        }}
        open={(selection, citation) => {
          const { documentId, revisionId } = selection.hit.item;
          props.open({
            documentId,
            revisionId,
            navigation: page?.navigation ?? navigation,
            filter,
            find: { query: selection.results.query, selection, citation },
          });
        }}
      />
    );
  const ListHeading = props.kind === 'history' ? props.heading : 'h2';
  const versionPeers = identityPeers(
    page?.items ?? [],
    (entry) => entry.revisionId,
    (entry) => [entry.title, new Date(entry.updatedAt).toLocaleString(locale)],
  );
  const title = documentId ? m.studio_workspace_versions({}, options) : copy.chapters;
  return (
    <section
      ref={list}
      className="studio-stack scroll-mt-24 border-t pt-3"
      aria-label={title}
      aria-busy={loading}
      tabIndex={-1}
    >
      {props.kind === 'chapters' && props.standalone ? null : (
        <ListHeading ref={heading} tabIndex={-1} className={props.kind === 'history' ? 'sr-only' : undefined}>
          {title}
        </ListHeading>
      )}
      {props.kind === 'chapters' && (
        <div className="studio-section-heading">
          <p className="studio-help">
            {props.standalone ? m.studio_workspace_private_help({}, options) : copy.listHelp}
          </p>
          <ToolbarButton
            label={findCopy[locale].title}
            icon={<Search />}
            ref={findButton}
            disabled={loading}
            onClick={() => {
              if (!current()) return;
              setExact(undefined);
              setFind({ query: '' });
            }}
          />
        </div>
      )}
      {props.kind === 'history' && (
        <div className="studio-action-row empty:hidden">
          {!searchingHistory && props.pinned && (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              disabled={loading}
              onClick={(event) => inspect(props.pinned!, event.currentTarget)}
            >
              {m.studio_book_history_pinned({}, options)}
            </Button>
          )}
          {canFindEarlier && !exact && (searchingHistory || !!earlier?.length || !!page?.nextCursor) && (
            <ToolbarButton
              label={searchingHistory ? m.header_search_close({}, options) : historyFindCopy[locale].title}
              icon={searchingHistory ? <X /> : <Search />}
              className="h-auto whitespace-normal"
              disabled={loading}
              onClick={() => {
                if (!current()) return;
                setScan(undefined);
                setHistoryQuery(searchingHistory ? undefined : '');
              }}
            />
          )}
        </div>
      )}
      {loading && !chapterPreview ? (
        <div role="status">
          {request.target
            ? m.studio_workspace_reading_version({}, options)
            : documentId
              ? m.studio_workspace_loading_versions({}, options)
              : m.studio_workspace_loading({}, options)}
          {!page ? <Skeleton className="mt-2 h-5 w-2/3" /> : null}
        </div>
      ) : null}
      {error && !chapterPreview ? (
        <div role="alert" className="studio-stack" ref={notice} tabIndex={-1}>
          <p>
            {expired
              ? documentId
                ? m.studio_book_history_stale({}, options)
                : m.arc_entry_chapters_expired({}, options)
              : error.message || m.studio_workspace_failure_unavailable({}, options)}
          </p>
          {!expired ? (
            <Button className="ui-control" type="button" variant="outline" onClick={() => load({ ...request })}>
              {m.studio_workspace_retry({}, options)}
            </Button>
          ) : null}
        </div>
      ) : null}
      {documentId && exact && current() ? (
        <div className="studio-stack rounded-md bg-muted/40 p-4" tabIndex={-1} ref={preview}>
          {searchingHistory && (
            <ToolbarButton
              label={m.search_results({}, options)}
              icon={<ArrowLeft className="rtl:rotate-180" />}
              onClick={closeInspection}
            />
          )}
          <p className="studio-help">{m.studio_book_history_readonly_help({}, options)}</p>
          {head &&
          !stale &&
          head.authorId === viewer.accountId &&
          exact.authorId === viewer.accountId &&
          head.catalogueId === catalogueId &&
          exact.catalogueId === catalogueId &&
          head.documentId === documentId &&
          exact.documentId === documentId &&
          head.revisionId === head.headRevisionId &&
          exact.headRevisionId === head.revisionId &&
          exact.revisionId !== head.revisionId ? (
            <ManuscriptComparison
              key={exact.revisionId}
              source={exact}
              head={head}
              locale={locale}
              current={current}
              initiallyOpen={
                props.kind === 'history' &&
                !!props.inspectPinned &&
                !!props.pinned &&
                sameHostedTarget(exact, props.pinned)
              }
            />
          ) : null}
          {props.kind === 'history' &&
            props.scene &&
            !stale &&
            exact.visibility === 'draft' &&
            exact.revisionId !== props.head.revisionId &&
            exact.headRevisionId === props.head.revisionId && (
              <HistoryScene
                key={'scene-' + exact.revisionId}
                {...props.scene}
                source={exact}
                blockQuery={searchingHistory ? historyQuery : undefined}
                locale={locale}
                disabled={loading || props.copyBlocked !== undefined}
              />
            )}
          <ManuscriptReadOnly view={exact} binding={binding} current={current} />
          {props.kind === 'history' &&
          props.head.visibility === exact.visibility &&
          exact.revisionId !== props.head.revisionId ? (
            <>
              {stale || exact.headRevisionId !== props.head.revisionId ? (
                <p role="alert">{copy.stale}</p>
              ) : (
                <>
                  <ManuscriptVersions head={props.head} source={exact} locale={locale} />
                  <p className="studio-help">{props.copyBlocked ?? m.arc_author_copy_help({}, options)}</p>
                  <Button
                    className="ui-control"
                    type="button"
                    disabled={loading || props.copyBlocked !== undefined}
                    onClick={() => props.copyVersion(exact)}
                  >
                    {m.studio_revision_copy({}, options)}
                  </Button>
                </>
              )}
            </>
          ) : null}
          <Button className="ui-control" type="button" variant="outline" onClick={closeInspection}>
            {m.studio_book_history_close_title({ title: exact.title }, options)}
          </Button>
        </div>
      ) : null}
      {missing ? (
        <div role="status" tabIndex={-1} ref={notice}>
          {m.arc_entry_chapters_missing({}, options)}
        </div>
      ) : page && !advance && (!page.items.length || (searchingHistory && !earlier?.length)) ? (
        <p>{documentId ? m.studio_book_history_page_empty({}, options) : m.studio_workspace_empty_page({}, options)}</p>
      ) : null}
      {props.kind === 'chapters' && page && (page.items.length > 6 || page.nextCursor || cursor || filter) ? (
        <ManuscriptFilter
          locale={locale}
          value={filter}
          change={setFilter}
          shown={visible.length}
          total={page.items.length}
        />
      ) : null}
      {advance && !earlier?.length && (
        <Button type="button" variant="outline" className="ui-control" onClick={() => setScan(undefined)}>
          {m.search_collection_check_stop({}, options)}
        </Button>
      )}
      {props.kind === 'history' &&
      searchingHistory &&
      page &&
      earlier &&
      (earlier.length > 0 || (!scan && page.nextCursor)) ? (
        <div hidden={!!exact}>
          <HistoryFind
            binding={binding}
            head={props.head}
            rows={earlier}
            query={historyQuery}
            resume={!!scan}
            advancing={advance}
            start={() => setScan({ remaining: 2 })}
            finished={() => setScan((previous) => previous && { ...previous, checked: page })}
            stop={() => setScan(undefined)}
            change={(query) => {
              setScan(undefined);
              setHistoryQuery(query);
            }}
            disabled={loading}
            current={current}
            denied={denied}
            observeHistoryHead={props.observeHistoryHead}
            inspect={inspect}
          />
        </div>
      ) : null}
      {page && !searchingHistory ? (
        <ol className="min-w-0 divide-y">
          {visible.map((item) => {
            const date = new Date(item.updatedAt).toLocaleString(locale);
            const updated = (
              <time className="studio-help" dateTime={item.updatedAt}>
                {date}
              </time>
            );
            const description = `${listId}-${item.revisionId}`;
            if (props.kind === 'chapters') {
              const selected = chapterPreview === item;
              const expanded = selected && !!(exact || error || loading);
              const normalizedTitle = item.title.trim().normalize();
              const matches = page.items.filter((other) => other.title.trim().normalize() === normalizedTitle);
              const ambiguous = matches.length > 1;
              const reference =
                ambiguous &&
                matches.some(
                  (other) =>
                    other.documentId !== item.documentId && new Date(other.updatedAt).toLocaleString(locale) === date,
                )
                  ? shortenIdentifier(
                      item.documentId,
                      matches.map((other) => other.documentId),
                    )
                  : undefined;
              const previewLabel = m.studio_workspace_preview({}, options);
              const edit = () =>
                props.open({
                  navigation: page.navigation,
                  filter,
                  documentId: item.documentId,
                  revisionId: item.revisionId,
                });
              return (
                <li
                  key={item.documentId}
                  aria-current={props.returnTo?.documentId === item.documentId ? 'true' : undefined}
                  className="ui-navigation-row min-w-0 rounded-lg py-1"
                >
                  <div className="flex items-center gap-2">
                    {ambiguous ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 justify-between gap-2 rounded-lg px-2 py-2 text-start whitespace-normal"
                        aria-haspopup="dialog"
                        aria-expanded={expanded}
                        disabled={loading}
                        ref={item.documentId === request.focusChapter ? chapterButton : undefined}
                        onClick={(event) => (expanded ? closeChapterPreview() : inspect(item, event.currentTarget))}
                      >
                        <span className="grid min-w-0 gap-1 wrap-anywhere">
                          <span className="text-base font-semibold">{item.title}</span>
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            {updated}
                            {reference && <bdi className="font-mono text-xs text-muted-foreground">{reference}</bdi>}
                          </span>
                        </span>
                        <span className="inline-flex min-h-10 max-w-1/2 shrink-0 items-center rounded-full bg-muted px-3 py-1 text-sm font-medium wrap-anywhere">
                          {previewLabel}
                        </span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 flex-col items-start gap-0 rounded-lg px-2 py-2 text-start font-normal whitespace-normal wrap-anywhere"
                        aria-label={m.studio_book_edit_chapter({ title: item.title }, options)}
                        aria-describedby={description}
                        disabled={loading}
                        ref={item.documentId === request.focusChapter ? chapterButton : undefined}
                        onClick={edit}
                      >
                        <span id={description + '-title'} className="text-base font-semibold">
                          {item.title}
                        </span>
                        <span id={description}>{updated}</span>
                      </Button>
                    )}
                    {!ambiguous ? (
                      <ToolbarButton
                        label={previewLabel}
                        icon={<Eye />}
                        compact
                        aria-describedby={description + '-title'}
                        aria-haspopup="dialog"
                        aria-expanded={expanded}
                        disabled={loading}
                        onClick={(event) => (expanded ? closeChapterPreview() : inspect(item, event.currentTarget))}
                      />
                    ) : null}
                  </div>
                  <Dialog
                    open={!!expanded}
                    onOpenChange={(next) => {
                      if (!next) closeChapterPreview();
                    }}
                  >
                    <DialogContent className="gap-3 sm:max-w-3xl" finalFocus={opener}>
                      <DialogTitle>
                        {previewLabel} · <bdi>{item.title}</bdi>
                      </DialogTitle>
                      {selected && loading ? (
                        <p role="status">{m.studio_workspace_reading_version({}, options)}</p>
                      ) : null}
                      {selected && error ? (
                        <div ref={notice} tabIndex={-1} role="alert" className="studio-action-row outline-offset-4">
                          <p>{m.studio_book_chapter_unavailable({}, options)}</p>
                          <Button
                            className="ui-control"
                            variant="outline"
                            type="button"
                            onClick={() => load({ ...request })}
                          >
                            {m.own_drafts_retry_selection({}, options)}
                          </Button>
                          {ambiguous ? (
                            <Button className="ui-control" type="button" onClick={edit}>
                              {m.studio_release_edit_draft({}, options)}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                      {selected && exact && current() ? (
                        <div
                          ref={preview}
                          tabIndex={-1}
                          className="studio-stack mb-3 max-w-[42rem] scroll-mt-24 rounded-md bg-muted/40 p-4 outline-offset-4"
                        >
                          {exact.headRevisionId !== exact.revisionId ? (
                            <p role="status">{m.studio_draft_changed({}, options)}</p>
                          ) : null}
                          <Button type="button" className="ui-control w-fit" onClick={edit}>
                            {m.studio_release_edit_draft({}, options)}
                          </Button>
                          <StudioDraftPreview heading="h3" title={exact.title} unsaved={false} locale={locale}>
                            <DocumentBody
                              renderExtension={previewStudioExtension}
                              document={exact.body}
                              renderImage={chapterImage}
                              locale={locale}
                              visitKey={exact.revisionId}
                            />
                          </StudioDraftPreview>
                        </div>
                      ) : null}
                    </DialogContent>
                  </Dialog>
                </li>
              );
            }
            return (
              <li key={item.revisionId} className="studio-section-heading py-3 wrap-anywhere">
                <div className="min-w-0" id={description}>
                  <p className="font-medium">{item.title}</p>
                  {updated}
                  {versionPeers.has(item.revisionId) && (
                    <>
                      {' '}
                      <ResourceIdentifier
                        label={m.studio_revision_id({}, options)}
                        value={item.revisionId}
                        peers={versionPeers.get(item.revisionId)}
                        locale={locale}
                      />
                    </>
                  )}
                </div>
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  className="ui-control-sm text-start"
                  aria-describedby={description}
                  disabled={loading}
                  onClick={(event) => inspect(item, event.currentTarget)}
                >
                  {m.studio_book_history_inspect({}, options)}
                </Button>
              </li>
            );
          })}
        </ol>
      ) : null}
      <div className="studio-action-row" hidden={searchingHistory && !!exact}>
        {(!page && cursor) || (documentId && error && request.target) ? (
          <Button
            className="ui-control"
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => move('first')}
          >
            {documentId ? m.studio_book_history_newest({}, options) : m.arc_entry_books_restart({}, options)}
          </Button>
        ) : null}
        {page && (
          <VersionPages
            navigation={page.navigation}
            next={page.nextCursor}
            section={title}
            busy={loading}
            onMove={(direction) => {
              if (scan) setScan({ remaining: direction === 'next' ? 2 : 0 });
              move(direction);
            }}
          />
        )}
      </div>
    </section>
  );
}
