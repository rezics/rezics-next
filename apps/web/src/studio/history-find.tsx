import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ListToolbar } from '@rezics/ui/toolbar';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { matchingSceneRows, sceneIndex, sceneExcerpt } from './chapter-scene';
import { sceneCopy } from './chapter-scene-copy';
import { historyFindCopy } from './history-find-copy';
import { fitsHistoryScene } from './history-scene';
import { sameHostedTarget } from './hosted-contract';
import { manuscriptNative } from './manuscript-actions';
import type { ManuscriptItem, ManuscriptView } from './manuscript-contract';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import { findCopy } from './manuscript-find-copy';

type Progress = {
  next: number;
  skipped: number;
  hit?: { item: ManuscriptItem; blocks: number[]; excerpt: ReturnType<typeof sceneExcerpt> };
  interrupted?: boolean;
};

type Props = {
  binding: Pick<ManuscriptBinding, 'viewer' | 'locale'>;
  head: ManuscriptView;
  rows: readonly ManuscriptItem[];
  query: string;
  resume: boolean;
  advancing: boolean;
  start: () => void;
  stop: () => void;
  finished: () => void;
  change: (value: string) => void;
  disabled: boolean;
  current: () => boolean;
  denied: () => void;
  observeHistoryHead: (head: ManuscriptView, revisionId: string) => void;
  inspect: (item: ManuscriptItem, button: HTMLButtonElement) => void;
};

// Results belong to this page. A submitted phrase can follow a fresh, admitted page.
export function HistoryFind({
  binding,
  head,
  rows,
  query,
  resume,
  advancing,
  start,
  stop,
  finished,
  change,
  disabled,
  current,
  denied,
  observeHistoryHead,
  inspect,
}: Props) {
  const { viewer, locale } = binding;
  const options = { locale };
  const copy = historyFindCopy[locale];
  const description = useId();
  const field = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const task = useRef<AbortController>(null);
  const [progress, setProgress] = useState<Progress>();
  const [busy, setBusy] = useState(false);
  const [onArrival, setOnArrival] = useState(resume);
  useVisibleRead(rows.length, onArrival && resume && !disabled ? 0 : null, () => {
    if (onArrival) void search(true);
  });
  const waiting = busy || advancing || (onArrival && resume);
  useLoadingFeedback(waiting, 'activity');
  useLayoutEffect(() => {
    if (current() && (!field.current?.value || document.activeElement === document.body))
      (field.current?.value.trim() ? submit.current : field.current)?.focus();
    return () => task.current?.abort();
  }, [current]);

  function cancel() {
    setOnArrival(false);
    stop();
    if (!task.current) return;
    task.current.abort();
    setProgress((last) => last && { ...last, interrupted: true });
    task.current = null;
    setBusy(false);
  }

  const more = progress && progress.next < rows.length ? progress : undefined;
  async function search(automatic = false) {
    if (!current() || task.current || disabled || !query.trim()) return;
    const controller = new AbortController();
    task.current = controller;
    setOnArrival(false);
    if (!automatic) {
      start();
      submit.current?.focus({ preventScroll: true });
    }
    setBusy(true);
    let next = more?.next ?? 0;
    let skipped = more?.skipped ?? 0;
    setProgress({ next, skipped });
    const active = () => !controller.signal.aborted && current();
    const { catalogueId, documentId } = head;
    try {
      // One admitted history page contains at most twenty versions.
      while (next < rows.length && active()) {
        await nextVisibleRead(controller.signal);
        if (!active()) return;
        const item = rows[next]!;
        if (item.catalogueId !== catalogueId || item.documentId !== documentId || item.revisionId === head.revisionId)
          return denied();
        const result = await readWithin(
          (signal) =>
            manuscriptNative.readDocument(
              {
                catalogueId,
                documentId,
                revisionId: item.revisionId,
                expectedViewer: viewer,
                locale,
              },
              signal,
            ),
          controller.signal,
          20_000,
        );
        if (!active()) return;
        if (!result.ok) {
          if (result.error.kind === 'withdrawn' || result.error.kind === 'denied') return denied();
          return setProgress({ next, skipped, interrupted: true });
        }
        const view = result.value;
        if (view.authorId !== viewer.accountId || view.visibility !== 'draft' || !sameHostedTarget(view, item))
          return denied();
        if (view.headRevisionId !== head.revisionId) return observeHistoryHead(head, view.headRevisionId);
        const fits = fitsHistoryScene(view.body);
        const matches = fits ? matchingSceneRows(sceneIndex(view.body).blocks, query, locale) : [];
        if (!fits) skipped++;
        next++;
        if (matches.length) {
          const blocks = matches.slice(0, 6).map((row) => row.first);
          const excerpt = sceneExcerpt(matches[0]!, query, locale);
          return setProgress({ next, skipped, hit: { item, blocks, excerpt } });
        }
        setProgress({ next, skipped });
      }
      if (active()) finished();
    } catch {
      if (active()) setProgress({ next, skipped, interrupted: true });
    } finally {
      if (active()) {
        task.current = null;
        setBusy(false);
      }
    }
  }

  const hit = progress?.hit;
  const action = progress?.interrupted
    ? m.exact_revision_retry({}, options)
    : more
      ? findCopy[locale].more
      : progress
        ? m.book_chapter_search_restart({}, options)
        : m.search_submit({}, options);
  return (
    <form
      data-private-writing
      className="studio-stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (waiting) {
          cancel();
          field.current?.focus();
        } else void search();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && waiting && !event.nativeEvent.isComposing) {
          event.preventDefault();
          event.stopPropagation();
          cancel();
          field.current?.focus();
        }
      }}
    >
      <p className="studio-help">{copy.help}</p>
      <ListToolbar
        label={copy.title}
        scopeClassName="grow basis-36"
        scope={
          <Input
            type="search"
            ref={field}
            aria-label={copy.title}
            placeholder={findCopy[locale].prompt}
            maxLength={256}
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={query}
            onChange={(event) => {
              cancel();
              setProgress(undefined);
              change(event.currentTarget.value);
            }}
          />
        }
        actions={
          <Button
            ref={submit}
            type="submit"
            className="ui-control h-auto whitespace-normal"
            variant={busy || hit || (progress && !more) ? 'outline' : 'default'}
            disabled={disabled || !query.trim()}
          >
            {waiting ? m.action_cancel({}, options) : action}
          </Button>
        }
      />
      <div role="status" aria-busy={waiting} className="grid gap-1 text-sm empty:hidden">
        {progress && (
          <>
            <p className="studio-help">
              {copy.checked} · {progress.next} / {rows.length}
            </p>
            {progress.skipped > 0 && (
              <p>
                {copy.skipped} · {progress.skipped}
              </p>
            )}
            {progress.interrupted ? <p>{findCopy[locale].interrupted}</p> : !hit && !waiting && <p>{copy.none}</p>}
            {hit && (
              <p>
                {sceneCopy[locale].blocks} · {hit.blocks.slice(0, 5).join(', ')}
                {hit.blocks.length > 5 && '…'}
              </p>
            )}
          </>
        )}
      </div>
      {hit && (
        <div className="studio-section-heading wrap-anywhere">
          <div className="min-w-0" id={description}>
            <p className="font-medium">{hit.item.title}</p>
            {hit.excerpt && (
              <p className="my-1 text-base">
                <bdi>
                  {hit.excerpt.before}
                  <mark className="rounded-xs bg-primary/15 font-semibold text-foreground">{hit.excerpt.match}</mark>
                  {hit.excerpt.after}
                </bdi>
              </p>
            )}
            <time className="studio-help" dateTime={hit.item.updatedAt}>
              {new Date(hit.item.updatedAt).toLocaleString(locale)}
            </time>{' '}
            <ResourceIdentifier
              label={m.studio_revision_id({}, options)}
              value={hit.item.revisionId}
              peers={rows.map((row) => row.revisionId)}
              locale={locale}
            />
          </div>
          <Button
            className="ui-control h-auto whitespace-normal"
            type="button"
            aria-describedby={description}
            disabled={disabled}
            onClick={(event) => inspect(hit.item, event.currentTarget)}
          >
            {m.studio_book_history_inspect({}, options)}
          </Button>
        </div>
      )}
    </form>
  );
}
