import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  FileSymlink,
  Link2,
  Plus,
  RefreshCw,
  Unlink,
} from 'lucide-react';
import { documentTextWithoutSpoilers } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { DocumentBody } from '../document-body';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove } from '../search/visited-pages';
import {
  memoCapturedAt,
  type MemoDetail,
  type MemoSummary,
  type MemoDirection,
  type MemoRelation,
  type MemoRelations,
  type MemoRelationChange,
} from './memo';
import { MemoRows, memoDate } from './memo-list';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export type LinkVisit = 'browse' | 'added' | 'removed' | 'changed' | 'refused';
type Props = {
  operations: MemoOperations;
  head: MemoDetail;
  locale: string;
  dirty: boolean;
  visit: LinkVisit | undefined;
  show: (next?: LinkVisit) => void;
  follow: (memo: MemoSummary) => void;
  reload: () => void;
  change: (relation: MemoRelationChange) => void;
};

export function RelatedMemos(props: Props) {
  const opener = useRef<HTMLButtonElement>(null);
  const title = m.notes_links_title();
  return (
    <>
      <Button
        ref={opener}
        type="button"
        variant="ghost"
        aria-haspopup="dialog"
        className={knowledgeControl}
        onClick={() => props.show('browse')}
      >
        <FileSymlink aria-hidden />
        {title}
      </Button>
      <ResponsiveDialog
        open={!!props.visit}
        title={title}
        description={m.notes_links_scope()}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
        className="sm:max-w-xl"
        onOpenChange={(open) => {
          if (!open) props.show();
        }}
      >
        {props.visit && <LinkBrowser {...props} />}
      </ResponsiveDialog>
    </>
  );
}

type Place = {
  direction: MemoDirection;
  cursor: string | undefined;
  trail: ReturnType<typeof startTrail>;
};
type Screen = MemoDirection | 'add';
type Choice = { kind: 'add'; memo: MemoSummary } | ({ kind: MemoDirection } & MemoRelation);

function first(direction: MemoDirection): Place {
  return { direction, cursor: undefined, trail: startTrail(undefined) };
}

function notice(visit: Props['visit']) {
  switch (visit) {
    case 'added':
      return m.notes_links_added();
    case 'removed':
      return m.notes_links_removed();
    case 'changed':
      return m.notes_links_changed();
    case 'refused':
      return m.notes_links_refused();
  }
}

function LinkBrowser(props: Props) {
  const { head, operations, locale, visit, dirty, show, reload } = props;
  const [place, setPlace] = useState(() => first('outgoing'));
  const [adding, setAdding] = useState(false);
  const [choice, setChoice] = useState<Choice>();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ place: Place; value: MemoRelations | 'changed' | 'retry' | 'stale' }>();
  const page = loaded?.place === place ? loaded.value : undefined;
  const target = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const title = adding
    ? m.notes_links_choose()
    : place.direction === 'outgoing'
      ? m.notes_links_out()
      : m.notes_links_in();
  const linked = typeof page === 'object' ? page.items : [];
  const writable = operations.can('revise');
  const eligible = writable && operations.can('list');
  const label = notice(visit);
  const excerpt = useMemo(() => {
    const line = documentTextWithoutSpoilers(head.body).trimStart().slice(0, 201).split('\n', 1)[0] ?? '';
    return Array.from(line).slice(0, 100).join('');
  }, [head.body]);

  useEffect(() => {
    if (!operations.current()) return;
    const controller = new AbortController();
    const { cursor, direction } = place;
    const request = { kind: 'relations' as const, memoId: head.memoId, direction, ...(cursor && { cursor }) };
    void readWithin((signal) => operations.read(request, signal), controller.signal, 20_000)
      .catch(() => ({ state: 'unavailable' as const }))
      .then((result) => {
        if (controller.signal.aborted || !operations.current()) return;
        const value =
          result.state === 'relations'
            ? result.page.versionId !== head.versionId
              ? 'changed'
              : result.page.next && place.trail.prior.includes(result.page.next)
                ? 'stale'
                : result.page
            : result.state === 'stale'
              ? 'stale'
              : result.state === 'missing'
                ? 'changed'
                : 'retry';
        setLoaded({ place, value });
      });
    return () => controller.abort();
  }, [place, operations, head.memoId, head.versionId]);

  function switchTo(view: Screen) {
    if (!operations.current()) return;
    show('browse');
    setAdding(view === 'add');
    if (view !== 'add' && view !== place.direction) setPlace(first(view));
  }
  function move(cursor: string | undefined, direction: PageMove) {
    setPlace({ direction: place.direction, cursor, trail: advanceTrail(place.trail, place.cursor, cursor, direction) });
    target.current?.focus();
    target.current?.scrollIntoView({ block: 'nearest' });
  }
  function inspect(next: Choice) {
    if (!operations.current()) return;
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setChoice(next);
  }
  function returnToList(changed: boolean) {
    if (changed) {
      setPlace(first(place.direction));
      setAttempt((n) => n + 1);
    }
    setChoice(undefined);
  }
  useLayoutEffect(() => {
    if (choice) {
      back.current?.focus();
      back.current?.scrollIntoView({ block: 'start' });
    } else if (origin.current) {
      const button = origin.current;
      origin.current = null;
      const focus = button.isConnected ? button : target.current;
      focus?.focus();
      focus?.scrollIntoView({ block: 'nearest' });
    }
  }, [choice]);

  const peers = identityPeers(
    linked,
    (item) => item.relationId,
    ({ memo }) => (memo ? [memo.excerpt.slice(0, 48), memoDate(memoCapturedAt(memo), locale)] : []),
  );
  const canChoose = eligible && !dirty && typeof page === 'object';
  const tab = knowledgeControl + ' flex-auto px-2 sm:flex-none';
  return (
    <div className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
      <div className="min-w-0 text-sm">
        {excerpt && <bdi className="line-clamp-2 font-medium">{excerpt}</bdi>}
        <time dateTime={memoCapturedAt(head)} className="text-muted-foreground">
          {memoDate(memoCapturedAt(head), locale)}
        </time>
      </div>
      <div hidden={!!choice} className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant={!adding && place.direction === 'outgoing' ? 'secondary' : 'ghost'}
            aria-pressed={!adding && place.direction === 'outgoing'}
            className={tab}
            onClick={() => switchTo('outgoing')}
          >
            <ArrowUpRight aria-hidden />
            {m.notes_links_out()}
          </Button>
          <Button
            variant={!adding && place.direction === 'incoming' ? 'secondary' : 'ghost'}
            aria-pressed={!adding && place.direction === 'incoming'}
            className={tab}
            onClick={() => switchTo('incoming')}
          >
            <ArrowDownLeft aria-hidden />
            {m.notes_links_in()}
          </Button>
          {eligible && (
            <Button
              className={tab + ' sm:ms-auto'}
              aria-pressed={adding}
              disabled={!canChoose}
              variant={adding ? 'secondary' : 'outline'}
              onClick={() => switchTo('add')}
            >
              <Plus aria-hidden />
              {m.notes_links_choose()}
            </Button>
          )}
        </div>
        {dirty && writable && <p className="text-sm text-muted-foreground">{m.notes_links_dirty()}</p>}
        {label && (
          <p role={visit === 'refused' || visit === 'changed' ? 'alert' : 'status'} className="text-sm">
            {label}
          </p>
        )}
        <h3 ref={target} tabIndex={-1} className="sr-only">
          {title}
        </h3>
        {adding && canChoose ? (
          <MemoRows
            list={{ kind: 'active' }}
            operations={operations}
            locale={locale}
            revision={attempt}
            picker={{ controls: () => null, excluded: head.memoId, disabled: (id) => id === head.memoId }}
            select={(row) => {
              if ('memoId' in row && row.memoId !== head.memoId) inspect({ kind: 'add', memo: row });
            }}
          />
        ) : !page ? (
          <p role="status" className="text-sm">
            {m.knowledge_navigation_preparing()}
          </p>
        ) : typeof page === 'string' ? (
          <div className="space-y-2 text-sm">
            <p role="alert">
              {page === 'changed'
                ? m.notes_links_source_changed()
                : page === 'stale'
                  ? m.knowledge_memo_stale()
                  : m.knowledge_private_unavailable()}
            </p>
            <Button
              variant="outline"
              className={knowledgeControl}
              disabled={page === 'changed' && dirty}
              onClick={() => {
                if (page === 'changed') reload();
                else setPlace(page === 'stale' ? first(place.direction) : { ...place });
              }}
            >
              {page === 'changed'
                ? m.notes_links_refresh()
                : page === 'stale'
                  ? m.knowledge_notebook_trash_restart()
                  : m.knowledge_navigation_retry()}
            </Button>
          </div>
        ) : (
          <>
            {linked.length === 0 && (
              <p role="status" className="text-sm text-muted-foreground py-2">
                {page.next || place.cursor
                  ? m.notes_links_sparse()
                  : place.direction === 'outgoing'
                    ? m.notes_links_empty_out()
                    : m.notes_links_empty_in()}
              </p>
            )}
            {linked.length > 0 && (
              <ul className="divide-y divide-border border-y border-border">
                {linked.map((entry) => {
                  const { memo, relationId } = entry;
                  const same = peers.get(relationId);
                  return (
                    <li key={relationId}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-3 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                        onClick={() => inspect({ kind: place.direction, ...entry })}
                      >
                        <span className="min-w-0 flex-1 space-y-1">
                          <bdi className="line-clamp-2 whitespace-pre-line">
                            {memo?.excerpt ?? m.knowledge_history_reference_unavailable()}
                          </bdi>
                          <span className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                            {memo && (
                              <time dateTime={memoCapturedAt(memo)}>{memoDate(memoCapturedAt(memo), locale)}</time>
                            )}
                            {same && <span className="font-mono">{shortenIdentifier(relationId, same)}</span>}
                          </span>
                        </span>
                        <ChevronRight aria-hidden className="size-4 shrink-0" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <VisitedPageNavigation
              current={place.cursor}
              offered={page.next}
              section={title}
              trail={place.trail}
              onSelect={move}
            />
            <Button className={knowledgeControl} variant="ghost" onClick={() => move(undefined, 'first')}>
              <RefreshCw aria-hidden />
              {m.notes_workspace_refresh()}
            </Button>
          </>
        )}
      </div>
      {choice && (
        <Peer
          {...props}
          choice={choice}
          back={back}
          cancel={returnToList}
          already={
            choice.kind === 'add' &&
            place.direction === 'outgoing' &&
            linked.some((link) => link.memo?.memoId === choice.memo.memoId)
          }
        />
      )}
    </div>
  );
}

function Peer({
  choice,
  operations,
  change,
  follow,
  cancel,
  back,
  locale,
  dirty,
  already,
}: Props & {
  choice: Choice;
  cancel: (changed: boolean) => void;
  back: RefObject<HTMLButtonElement | null>;
  already: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [removing, setRemoving] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const [read, setRead] = useState<MemoDetail | 'changed' | 'retry'>();
  const memo = choice.memo;
  useEffect(() => {
    if (!memo || !operations.current()) return;
    const controller = new AbortController();
    void readWithin(
      (signal) => operations.read({ kind: 'read', memoId: memo.memoId, resolveLinks: false }, signal),
      controller.signal,
      20_000,
    )
      .catch(() => ({ state: 'unavailable' as const }))
      .then((result) => {
        if (controller.signal.aborted || !operations.current()) return;
        if (result.state === 'detail') {
          const { detail } = result;
          setRead(
            detail.memoId === memo.memoId &&
              detail.versionId === memo.versionId &&
              detail.revisionId === memo.revisionId
              ? detail
              : 'changed',
          );
        } else setRead(result.state === 'unavailable' ? 'retry' : 'changed');
      });
    return () => controller.abort();
  }, [operations, attempt, memo]);
  const ready = typeof read === 'object';
  return (
    <div className="min-w-0 space-y-3">
      <Button
        ref={back}
        type="button"
        variant="ghost"
        className={knowledgeControl}
        onClick={() => cancel(read === 'changed')}
      >
        <ArrowLeft aria-hidden />
        {choice.kind === 'add' ? m.knowledge_memo_insert_back() : m.notes_links_back()}
      </Button>
      {!memo ? (
        <p className="text-sm">{m.knowledge_history_reference_unavailable()}</p>
      ) : !read ? (
        <p role="status" className="text-sm">
          {m.knowledge_navigation_preparing()}
        </p>
      ) : !ready ? (
        <div className="space-y-2">
          <p role="alert">
            {read === 'changed' ? m.notes_workspace_develop_stale() : m.knowledge_private_unavailable()}
          </p>
          {read === 'retry' && (
            <Button
              className={knowledgeControl}
              variant="outline"
              onClick={() => {
                setRead(undefined);
                setAttempt((n) => n + 1);
              }}
            >
              {m.knowledge_navigation_retry()}
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2 border-y border-border py-3">
          <time className="text-sm text-muted-foreground" dateTime={memoCapturedAt(read)}>
            {memoDate(memoCapturedAt(read), locale)}
          </time>
          <DocumentBody document={read.body} locale={locale} />
        </div>
      )}
      {already && (
        <p role="status" className="text-sm">
          {m.notes_links_already()}
        </p>
      )}
      {removing && (
        <p role="alert" className="text-sm">
          {m.notes_links_confirm()}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ready &&
          memo &&
          !removing &&
          (choice.kind === 'add' && !already ? (
            <Button
              className={knowledgeControl}
              disabled={dirty}
              onClick={() => change({ add: memo.memoId, expectedTargetVersionId: memo.versionId })}
            >
              <Link2 aria-hidden />
              {m.notes_links_connect()}
            </Button>
          ) : (
            <Button className={knowledgeControl} onClick={() => follow(memo)}>
              {m.notes_links_follow()}
            </Button>
          ))}
        {choice.kind === 'outgoing' && operations.can('revise') && (!memo || ready) && (
          <>
            {removing && (
              <Button
                ref={keepButton}
                className={knowledgeControl}
                variant="ghost"
                onClick={() => {
                  setRemoving(false);
                  removeButton.current?.focus();
                }}
              >
                {m.editor_cancel()}
              </Button>
            )}
            <Button
              ref={removeButton}
              className={knowledgeControl}
              variant={removing ? 'destructive' : 'outline'}
              disabled={dirty}
              onClick={() => {
                if (removing) change({ remove: choice.relationId });
                else {
                  setRemoving(true);
                  requestAnimationFrame(() => keepButton.current?.focus());
                }
              }}
            >
              <Unlink aria-hidden />
              {m.editor_unlink()}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
