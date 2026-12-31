import { documentText } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { BookOpen, History, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { sameHostedTarget } from './hosted-contract';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem, ManuscriptPage } from './manuscript-contract';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { findCopy } from './manuscript-find-copy';
import { ReferenceSearch } from './manuscript-reference-search';
import { ManuscriptFilter, matchingTitles } from './manuscript-filter';
import { referenceCopy } from './manuscript-reference-copy';
import { SceneDialog, type SceneHost, type SceneRequest } from './chapter-scene-view';
import { sceneCopy } from './chapter-scene-copy';
import {
  RecentReferences,
  rememberReference,
  type Consultation,
  type Place,
  type RecentReference,
} from './manuscript-reference-recent';
import { ReferenceText, restoreMatch } from './manuscript-reference-text';
import {
  admitVersionAddress,
  initialVersionNavigation,
  versionAddress,
  type VersionMovement,
  type VersionNavigation,
} from './version-navigation';
import './manuscript-reference.css';

type Request =
  | { kind: 'list'; navigation: VersionNavigation; chapter?: ManuscriptItem }
  | { kind: 'read'; item: ManuscriptItem; peers: string[]; place?: Place | undefined };
type Answer =
  | { kind: 'list'; page: ManuscriptPage; navigation: VersionNavigation }
  | { kind: 'text'; text: string; latest: boolean; restored?: { place: Place; matches: Uint32Array } | undefined }
  | { kind: 'unavailable' | 'denied' };

type Props = {
  scenes?: SceneHost | undefined;
  panel: RefObject<HTMLElement | null>;
  binding: Pick<ManuscriptBinding, 'locale' | 'viewer'>;
  catalogueId: string;
  writingId: string | undefined;
  current: () => boolean;
  close: () => void;
  write: () => void;
};

const first = (): Request => ({ kind: 'list', navigation: initialVersionNavigation() });

/** The writer owns the only editable document. Scene review reads the chosen save separately from the text projection. */
export function ManuscriptReference({ scenes, panel, binding, catalogueId, writingId, current, close, write }: Props) {
  const { viewer, locale } = binding;
  const options = { locale };
  const copy = referenceCopy[locale];
  const [request, setRequest] = useState<Request>(first);
  const listId = useId();
  const [finding, setFinding] = useState(false);
  const findButton = useRef<HTMLButtonElement>(null);
  const [scene, setScene] = useState<SceneRequest>();
  const [answer, setAnswer] = useState<Answer>();
  const [filter, setFilter] = useState('');
  const chapters = useRef(initialVersionNavigation());
  const [recent, setRecent] = useState<RecentReference[]>([]);
  const remember = useCallback(
    (entry: Consultation) => {
      const next = { ...entry, chapters: chapters.current, filter };
      setRecent((previous) => rememberReference(previous, next));
    },
    [filter],
  );
  const [documentPeers, setDocumentPeers] = useState<string[]>([]);
  const chapter = request.kind === 'list' ? request.chapter : undefined;
  const item = request.kind === 'read' ? request.item : undefined;
  const source = item ?? chapter;
  const page = answer?.kind === 'list' ? answer.page : undefined;
  const active = current();
  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    element.scrollTop = 0;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: 'nearest' });
  }, [panel, request]);

  useEffect(() => {
    if (!current()) return;
    const controller = new AbortController();
    const { signal } = controller;
    const address = { expectedViewer: viewer, locale, catalogueId };
    async function read(): Promise<Answer> {
      if (request.kind === 'read') {
        const { item, place } = request;
        if (item.catalogueId !== catalogueId || item.documentId === catalogueId) return { kind: 'denied' };
        const { documentId, revisionId } = item;
        const result = await readWithin(
          (child) => manuscriptNative.readDocument({ ...address, documentId, revisionId }, child),
          signal,
          20_000,
        );
        if (!result.ok) return failure(result.error.kind);
        const view = result.value;
        if (view.authorId !== viewer.accountId || view.visibility !== 'draft' || !sameHostedTarget(view, item))
          return { kind: 'denied' };
        const text = documentText(view.body);
        const latest = view.headRevisionId === revisionId;
        if (!place) return { kind: 'text', text, latest };
        const matches = restoreMatch(text, place);
        if (!matches) return { kind: 'unavailable' };
        return { kind: 'text', text, latest, restored: { place, matches } };
      }
      const { navigation, chapter } = request;
      const cursor = navigation.staged ? navigation.staged.cursor : navigation.cursor;
      const result = await readWithin(
        (child) =>
          chapter
            ? manuscriptNative.listRevisions({ ...address, documentId: chapter.documentId, cursor }, child)
            : manuscriptNative.listDocuments({ ...address, cursor }, child),
        signal,
        20_000,
      );
      if (!result.ok) return failure(result.error.kind);
      const page = result.value;
      if (
        page.items.some(
          (row) =>
            row.catalogueId !== catalogueId ||
            row.documentId === catalogueId ||
            (chapter && row.documentId !== chapter.documentId),
        )
      )
        return { kind: 'denied' };
      if (cursor && page.nextCursor === cursor) return { kind: 'unavailable' };
      return {
        kind: 'list',
        page,
        navigation: navigation.staged
          ? admitVersionAddress(navigation, navigation.staged)
          : { ...navigation, admitted: true },
      };
    }
    function failure(kind: string): Answer {
      return { kind: kind === 'denied' || kind === 'withdrawn' ? 'denied' : 'unavailable' };
    }
    void read()
      .catch((): Answer => ({ kind: 'unavailable' }))
      .then((result) => {
        if (signal.aborted || !current()) return;
        if (result.kind === 'list' && !chapter) chapters.current = result.navigation;
        if (result.kind === 'denied') setRecent([]);
        setAnswer(result);
      });
    return () => controller.abort();
  }, [request, viewer, locale, catalogueId, current, chapter]);

  function load(next: Request) {
    if (!current() || (next.kind === 'read' && next.item.documentId === writingId)) return;
    setAnswer(undefined);
    setRequest(next);
  }
  function move(movement: VersionMovement) {
    if (request.kind !== 'list' || answer?.kind !== 'list') return;
    const staged = versionAddress(answer.navigation, movement, answer.page.nextCursor);
    if (staged) load({ ...request, navigation: { ...answer.navigation, staged } });
  }
  const rows = page?.items.filter((row) => row.documentId !== writingId) ?? [];
  const visible = chapter ? rows : matchingTitles(rows, filter, locale);
  const peers = rows.map((row) => (chapter ? row.revisionId : row.documentId));
  const denied = answer?.kind === 'denied';
  if (!active) return null;
  const reviewing = scene && scene.state === scenes?.state;
  function copyScene(row: ManuscriptItem, description?: string) {
    if (!scenes) return null;
    const { state, visit } = scenes;
    return (
      <Button
        className="ui-control shrink-0"
        variant="outline"
        type="button"
        aria-haspopup="dialog"
        aria-describedby={description}
        onClick={({ currentTarget }) => {
          if (visit.canStartScene(state)) setScene({ state, item: row, trigger: currentTarget });
        }}
      >
        {sceneCopy[locale].entry}
      </Button>
    );
  }
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      className="studio-reference studio-stack scroll-mt-24"
      aria-label={copy.title}
      onKeyDown={(event) => {
        if (!reviewing && event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      }}
    >
      {reviewing && scenes && (
        <SceneDialog
          host={scenes}
          locale={locale}
          request={scene}
          close={(refresh) => {
            setScene(undefined);
            if (refresh) load(first());
            else requestAnimationFrame(() => scene.trigger.focus());
          }}
        />
      )}
      <div className="studio-reference-header flex flex-wrap items-center gap-1">
        <strong className="me-auto">{copy.title}</strong>
        {!denied && recent.length > 0 && (
          <RecentReferences
            entries={recent}
            locale={locale}
            choose={({ item, chapters: list, filter, place }) => {
              if (!current() || item.documentId === writingId) return;
              setFinding(false);
              chapters.current = list;
              setFilter(filter);
              setDocumentPeers(recent.map((row) => row.item.documentId));
              load({ kind: 'read', item, place, peers: recent.map((row) => row.item.revisionId) });
            }}
          />
        )}
        <ToolbarButton label={m.studio_workspace_write({}, options)} onClick={write} />
        <Button
          size="icon"
          variant="ghost"
          type="button"
          className="ui-touch-target"
          aria-label={copy.close}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      {denied ? (
        <p role="alert">{m.studio_book_denied({}, options)}</p>
      ) : finding ? (
        <ReferenceSearch
          key={writingId}
          binding={binding}
          catalogueId={catalogueId}
          writingId={writingId}
          current={current}
          remember={remember}
          denied={() => {
            setRecent([]);
            setAnswer({ kind: 'denied' });
            if (panel.current?.contains(document.activeElement)) panel.current.focus();
          }}
          close={() => {
            setFinding(false);
            requestAnimationFrame(() => findButton.current?.focus());
          }}
        />
      ) : (
        <>
          {source ? (
            <div className="grid gap-1">
              <div className="flex flex-wrap items-center gap-x-2">
                <strong dir="auto" className="text-lg leading-tight wrap-anywhere">
                  {source.title}
                </strong>
                <ResourceIdentifier
                  label={m.knowledge_private_document_id({}, options)}
                  value={source.documentId}
                  peers={documentPeers}
                  locale={locale}
                />
              </div>
              {request.kind === 'read' && (
                <div className="studio-help flex flex-wrap items-center gap-x-2">
                  <time dateTime={source.updatedAt}>{new Date(source.updatedAt).toLocaleString(locale)}</time>
                  <ResourceIdentifier
                    label={m.studio_revision_id({}, options)}
                    value={source.revisionId}
                    peers={request.peers}
                    locale={locale}
                  />
                </div>
              )}
              <div className="-ms-2 flex flex-wrap">
                <ToolbarButton
                  label={copy.swap}
                  icon={<BookOpen />}
                  onClick={() => load({ kind: 'list', navigation: chapters.current })}
                />
                {item && (
                  <ToolbarButton
                    label={m.studio_revision_heading({}, options)}
                    icon={<History />}
                    onClick={() => load({ kind: 'list', chapter: item, navigation: initialVersionNavigation() })}
                  />
                )}
                {answer?.kind === 'text' && (
                  <ToolbarButton
                    label={copy.check}
                    icon={<RefreshCw />}
                    onClick={() => load({ ...request, place: recent[0]?.place })}
                  />
                )}
              </div>
            </div>
          ) : (
            <p className="studio-help">{scenes ? sceneCopy[locale].choose : copy.choose}</p>
          )}
          {!answer && (
            <p role="status">
              {item
                ? m.studio_workspace_reading_version({}, options)
                : chapter
                  ? m.studio_workspace_loading_versions({}, options)
                  : m.studio_workspace_loading({}, options)}
            </p>
          )}
          {answer?.kind === 'unavailable' && (
            <div role="alert" className="studio-stack">
              <p>
                {item
                  ? m.studio_book_chapter_unavailable({}, options)
                  : m.studio_revision_navigation_failed({}, options)}
              </p>
              <Button type="button" variant="outline" className="ui-control" onClick={() => load({ ...request })}>
                {m.studio_workspace_retry({}, options)}
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="ui-control"
                onClick={() => {
                  setFilter('');
                  load(first());
                }}
              >
                {m.arc_entry_books_restart({}, options)}
              </Button>
            </div>
          )}
          {answer?.kind === 'text' && item && (
            <>
              <p className="studio-help" role="status">
                {answer.latest ? copy.current : copy.older}
              </p>
              {item && answer.latest && copyScene(item)}
              <ReferenceText
                text={answer.text}
                locale={locale}
                item={item}
                remember={remember}
                restored={answer.restored}
              />
            </>
          )}
          {answer?.kind === 'list' && (
            <>
              {chapter ? (
                <strong>{m.studio_revision_heading({}, options)}</strong>
              ) : (
                <>
                  <ToolbarButton
                    label={findCopy[locale].title}
                    icon={<Search />}
                    ref={findButton}
                    onClick={() => setFinding(true)}
                  />
                  <ManuscriptFilter
                    value={filter}
                    change={setFilter}
                    locale={locale}
                    shown={visible.length}
                    total={rows.length}
                  />
                </>
              )}
              {!rows.length ? (
                <p role="status">{chapter ? m.studio_book_history_page_empty({}, options) : copy.empty}</p>
              ) : null}
              {visible.length > 0 && (
                <ol className="min-h-24 divide-y overflow-y-auto overscroll-contain">
                  {visible.map((row, index) => (
                    <li key={row.revisionId} className="flex items-center gap-1">
                      <Button
                        id={listId + index}
                        type="button"
                        variant="ghost"
                        className="h-auto min-w-0 flex-1 flex-col items-start gap-1 rounded-lg px-2 py-2 text-start whitespace-normal wrap-anywhere"
                        onClick={() => {
                          if (!chapter) setDocumentPeers(peers);
                          load({ kind: 'read', item: row, peers: chapter ? peers : [] });
                        }}
                      >
                        <span dir="auto" className="text-base font-semibold">
                          {row.title}
                        </span>
                        <span className="studio-help flex flex-wrap gap-x-2 font-normal">
                          <time dateTime={row.updatedAt}>{new Date(row.updatedAt).toLocaleString(locale)}</time>
                          <bdi className="font-mono text-xs">
                            {shortenIdentifier(chapter ? row.revisionId : row.documentId, peers)}
                          </bdi>
                        </span>
                      </Button>
                      {!chapter && copyScene(row, listId + index)}
                    </li>
                  ))}
                </ol>
              )}
              <div className="flex flex-wrap gap-1 empty:hidden">
                {answer.navigation.cursor && (
                  <Button type="button" className="ui-control-sm" variant="ghost" onClick={() => move('first')}>
                    {chapter ? m.studio_revision_first({}, options) : m.arc_entry_books_restart({}, options)}
                  </Button>
                )}
                {answer.navigation.predecessors.length > 0 && (
                  <Button type="button" className="ui-control-sm" variant="outline" onClick={() => move('previous')}>
                    {chapter ? m.studio_revision_previous({}, options) : m.own_drafts_previous({}, options)}
                  </Button>
                )}
                {answer.page.nextCursor && (
                  <Button type="button" className="ui-control-sm" variant="outline" onClick={() => move('next')}>
                    {chapter ? m.studio_book_history_older({}, options) : m.studio_workspace_next({}, options)}
                  </Button>
                )}
              </div>
            </>
          )}
        </>
      )}
    </aside>
  );
}
