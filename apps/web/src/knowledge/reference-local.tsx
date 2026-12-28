import { findSnapshotPassages } from '@rezics/editor';
import {
  ReferenceFinder,
  firstReferencePage,
  type ReferenceHit,
  type ReferencePosition,
  type ReferenceSearch,
} from './reference-finder';
import { X } from 'lucide-react';
import { KnowledgeOutlineRows } from './navigation-page';
import { KnowledgeOutlineReading } from './navigation-reading';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import type { KnowledgePrivateOperations } from './private-page';
import { ReferencePassages, savedPassages } from './reference-passages';
import { referenceCopy } from './reference-copy';
import { parseReferenceTarget, type KnowledgeReferenceTarget } from './reference-model';
import type { ReferenceInspector } from './reference-read';
import { KnowledgeDetails, knowledgeControl, KnowledgeIdentity } from './workspace';

type Page = { parentPlacementId: string | null; cursor: string | null };
type Exact = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;
export type CheckedNote = { title: string; excerpt?: string; position?: number; preceding?: string | undefined };
type View =
  | { state: 'outline' }
  | { state: 'loading' }
  | {
      state: 'review';
      title: string;
      excerpt: string;
      target: Exact;
      suffix: string;
      passages?: ReturnType<typeof savedPassages>;
      choosing?: boolean;
    }
  | { state: 'failed' | 'changed' };
export type LocalReferenceSource = ReferenceSearch & {
  notebookId: string;
  documentId: string | null;
  read: (page: Page) => ReturnType<KnowledgePrivateOperations['readOutline']>;
  current: () => boolean;
  retire: (state: 'signed-out' | 'retired') => void;
};

/** Read one layer or one selected target. Only a confirmed native identity leaves this picker. */
export function LocalReferencePicker({
  source,
  locale,
  inspect,
  onChoose,
  destination,
  live = false,
  initiallyOpen = false,
  onOpenChange,
}: {
  source: LocalReferenceSource;
  locale: string;
  inspect: ReferenceInspector;
  live?: boolean;
  initiallyOpen?: boolean;
  onChoose: (target: Exact, note: CheckedNote) => void;
  destination: Omit<Exact, 'kind'>;
  onOpenChange: (open: boolean) => void;
}) {
  const [view, setView] = useState<View | null>(initiallyOpen ? { state: 'outline' } : null);
  const [search, setSearch] = useState<ReferencePosition>();
  const [reading, setReading] = useState<KnowledgeOutlineReading>();
  const origin = useRef<HTMLButtonElement | null>(null);
  const sequence = useRef(0);
  const [focus] = useState(createAuthoringNavigationFocus);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const id = useId();
  const options = { locale: locale as never };
  const copy = referenceCopy(locale);
  const button = { type: 'button' as const, variant: 'outline' as const };
  const open = view !== null;
  useLayoutEffect(() => {
    onOpenChange(open);
    return () => onOpenChange(false);
  }, [open, onOpenChange]);
  // A new source object can accompany every keystroke. The caller keys the visit
  // by notebook, document, entry and language, and retires the whole editor on sign-out.
  const currentSource = useRef(source);
  currentSource.current = source;
  useLayoutEffect(() => {
    if (!open) return;
    const { notebookId } = currentSource.current;
    let active = true;
    const outline = new KnowledgeOutlineReading(
      async (request) => {
        if (request.kind !== 'outline' || request.notebookId !== notebookId) return { state: 'changed' };
        const result = await currentSource.current.read({
          parentPlacementId: request.parentPlacementId,
          cursor: request.cursor ?? null,
        });
        if (!active || !currentSource.current.current()) return { state: 'retired' };
        if (result.state === 'retired' || result.state === 'signed-out') {
          currentSource.current.retire(result.state);
          return { state: result.state };
        }
        if (result.state !== 'ready')
          return { state: result.state === 'unavailable' || result.state === 'denied' ? result.state : 'changed' };
        const { page } = result;
        if (
          page.notebookId !== notebookId ||
          page.parentPlacementId !== request.parentPlacementId ||
          (request.cursor && request.cursor === page.next)
        )
          return { state: 'changed' };
        return { state: 'ready', page: { kind: 'outline', ...page } };
      },
      { request: { kind: 'outline', notebookId, parentPlacementId: null }, breadcrumbs: [] },
      false,
      () => currentSource.current.current(),
    );
    const stop = outline.subscribe(() => {
      const state = outline.getSnapshot().branches.get(null)?.state;
      if (state === 'changed' || state === 'denied') {
        sequence.current++;
        origin.current = null;
        setSearch(undefined);
        setView({ state: 'outline' });
      }
    });
    setReading(outline);
    queueMicrotask(() => void outline.open());
    return () => {
      active = false;
      stop();
      outline.retire();
    };
  }, [open]);
  useLayoutEffect(
    () => () => {
      sequence.current++;
      focus.cancel();
    },
    [focus],
  );
  useLayoutEffect(() => {
    if (view?.state === 'loading') return;
    const target = !view
      ? opener.current
      : view.state === 'outline' && origin.current?.isConnected
        ? origin.current
        : panel.current;
    focus.arrive(target);
  }, [view, focus]);

  useLayoutEffect(() => {
    const clear = () => {
      sequence.current++;
      setSearch(undefined);
      setView(null);
    };
    window.addEventListener('pagehide', clear);
    return () => window.removeEventListener('pagehide', clear);
  }, []);

  function dismiss(control: HTMLElement, keyboard: boolean) {
    sequence.current++;
    origin.current = null;
    focus.request(control, keyboard, source.current);
    setView(null);
  }

  async function read(
    event: MouseEvent<HTMLButtonElement>,
    suffix: string,
    target: Exact | { kind: 'document'; documentId: string },
    selected?: string,
    hit?: ReferenceHit,
  ) {
    if (!source.current() || view?.state === 'loading') return;
    if (target.kind === 'document') origin.current = event.currentTarget;
    const ticket = ++sequence.current;
    const current = () => ticket === sequence.current && source.current();
    focus.request(event.currentTarget, event.detail === 0, current);
    if (event.detail !== 0) panel.current?.scrollIntoView({ block: 'start' });
    setView({ state: 'loading' });
    try {
      const checkedTarget = live ? { kind: 'document' as const, documentId: target.documentId } : target;
      const result = await inspect({ target: checkedTarget, locale, notebookId: source.notebookId });
      if (!current()) return;
      if (result.state === 'retired' || result.state === 'signed-out') return source.retire(result.state);
      if (
        result.state === 'ready' &&
        result.documentId === target.documentId &&
        result.documentId !== source.documentId &&
        (!result.mediaSelection ||
          (result.mediaSelection.representation === 'authoring' &&
            result.mediaSelection.documentId === result.documentId &&
            result.mediaSelection.revisionId === result.revisionId &&
            result.mediaSelection.sourceSha256 === result.sha256))
      ) {
        if (hit) {
          const match =
            'revisionId' in hit && hit.revisionId === result.revisionId
              ? findSnapshotPassages(result.body, hit.text, 0, 1).passages[0]
              : undefined;
          if (
            hit.title !== result.title ||
            ('revisionId' in hit &&
              (!match || match.before !== hit.before || match.text !== hit.text || match.after !== hit.after))
          ) {
            setView({ state: 'changed' });
            return;
          }
        }
        const exact = parseReferenceTarget({
          kind: 'revision',
          documentId: result.documentId,
          revisionId: result.revisionId,
          sha256: result.sha256,
        });
        if (exact?.kind === 'revision') {
          if (target.kind === 'revision' && target.blockId !== undefined) {
            // Recheck the selected block itself. A second identical paragraph cannot stand in for it.
            const passage = savedPassages(result.body, target.blockId, true).items.find(
              (item) => item.id === target.blockId,
            );
            if (
              exact.revisionId !== target.revisionId ||
              exact.sha256 !== target.sha256 ||
              !passage ||
              passage.text !== selected
            ) {
              setView({ state: 'failed' });
              return;
            }
            setView(null);
            onChoose(target, {
              title: result.title + suffix,
              excerpt: passage.text,
              position: passage.number,
              preceding: passage.preceding,
            });
            return;
          }
          // Keep a short reading cue only in the review, never in the authored label.
          const text = documentTextOutsideSpoilers(result.body).join(' … ').trim();
          const excerpt =
            hit && 'text' in hit
              ? hit.before + hit.text + hit.after
              : text.length > 240
                ? text.slice(0, 240).trimEnd() + '…'
                : text;
          if (target.kind === 'document') {
            setView({
              state: 'review',
              title: result.title,
              excerpt,
              target: exact,
              suffix,
              ...(!live && { passages: savedPassages(result.body, undefined, true) }),
            });
            return;
          }
          if (target.revisionId === exact.revisionId && target.sha256 === exact.sha256) {
            setView(null);
            onChoose(exact, { title: result.title + suffix, excerpt });
            return;
          }
        }
      }
    } catch {
      if (!current()) return;
    }
    setView({ state: 'failed' });
  }

  function togglePassages(event: MouseEvent<HTMLButtonElement>) {
    if (view?.state !== 'review') return;
    focus.request(event.currentTarget, event.detail === 0, source.current);
    if (event.detail !== 0) panel.current?.scrollIntoView({ block: 'start' });
    setView({ ...view, choosing: !view.choosing });
  }

  if (!view)
    return (
      <Button
        className={knowledgeControl}
        {...button}
        ref={opener}
        onClick={(event) => {
          origin.current = null;
          focus.request(event.currentTarget, event.detail === 0, source.current);
          setView({ state: 'outline' });
        }}
      >
        {m.knowledge_reference_local({}, options)}
      </Button>
    );
  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        if (search && view.state !== 'outline') {
          sequence.current++;
          setView({ state: 'outline' });
        } else if (event.target instanceof HTMLElement) dismiss(event.target, true);
      }}
      aria-labelledby={id}
      className="min-w-0 scroll-mt-32 space-y-3 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="flex items-center justify-between gap-2">
        <p id={id} className="text-sm font-medium">
          {m.knowledge_reference_local({}, options)}
        </p>
        <Button
          type="button"
          variant="ghost"
          className="ui-touch-target"
          size="icon"
          aria-label={m.knowledge_reference_localClose({}, options)}
          title={m.knowledge_reference_localClose({}, options)}
          onClick={(event) => dismiss(event.currentTarget, event.detail === 0)}
        >
          <X aria-hidden />
        </Button>
      </div>
      {view.state === 'loading' && <p role="status">{copy.loading}</p>}
      {view.state === 'failed' && <p role="alert">{m.knowledge_reference_localFailed({}, options)}</p>}
      {view.state === 'changed' && (
        <p role="alert">
          {m.knowledge_backlinks_live_changed({}, options)} {m.knowledge_reference_localFailed({}, options)}
        </p>
      )}
      {view.state === 'outline' && search && (
        <ReferenceFinder
          source={source}
          locale={locale}
          initial={search}
          remember={setSearch}
          close={() => {
            setSearch(undefined);
            panel.current?.focus();
          }}
          inspect={(event, row, suffix) =>
            void read(event, suffix, { kind: 'document', documentId: row.documentId }, undefined, row)
          }
        />
      )}
      <div hidden={view.state !== 'outline' || !!search}>
        {reading && (
          <KnowledgeOutlineRows
            reading={reading}
            locale={locale}
            binding=""
            selectedDocumentId={source.documentId ?? undefined}
            canCreateChild={false}
            find={source.findTitles ? (query) => setSearch(firstReferencePage('title', query)) : undefined}
            findBody={source.findBodies ? (query) => setSearch(firstReferencePage('body', query)) : undefined}
            inspectNote={(event, documentId, suffix) => void read(event, suffix, { kind: 'document', documentId })}
          />
        )}
      </div>
      {view.state === 'review' && (
        <>
          <p>
            <bdi className="font-medium">{view.title + view.suffix}</bdi>
          </p>
          {view.choosing && view.passages ? (
            <ReferencePassages
              locale={locale}
              passages={view.passages}
              initialQuery={search?.mode === 'body' ? search.query.trim() : ''}
              sameRevision={false}
              anchor={
                destination.documentId === view.target.documentId &&
                destination.revisionId === view.target.revisionId &&
                destination.sha256 === view.target.sha256
                  ? destination.blockId
                  : undefined
              }
              choose={(blockId, text, event) => void read(event, view.suffix, { ...view.target, blockId }, text)}
            />
          ) : (
            view.excerpt && (
              <blockquote dir="auto" className="border-s-2 border-border ps-3 text-sm leading-relaxed">
                {view.excerpt}
              </blockquote>
            )
          )}
          <KnowledgeDetails label={copy.details}>
            <dl className="space-y-2">
              <KnowledgeIdentity locale={locale} label={copy.documentId} value={view.target.documentId} />
              <KnowledgeIdentity locale={locale} label={copy.revisionId} value={view.target.revisionId} />
              <KnowledgeIdentity locale={locale} label={copy.digest} value={view.target.sha256} />
            </dl>
          </KnowledgeDetails>
        </>
      )}
      {(view.state === 'review' || view.state === 'failed' || view.state === 'changed') && (
        <div className="flex flex-wrap gap-2">
          {view.state === 'review' && view.choosing && (
            <Button className={knowledgeControl} {...button} onClick={togglePassages}>
              {copy.whole}
            </Button>
          )}
          {view.state === 'review' && !view.choosing && (
            <Button
              className={knowledgeControl}
              type="button"
              onClick={(event) => void read(event, view.suffix, view.target)}
            >
              {live ? m.knowledge_reference_liveConfirm({}, options) : m.knowledge_reference_localWhole({}, options)}
            </Button>
          )}
          {view.state === 'review' && !view.choosing && !!view.passages?.items.length && (
            <Button className={knowledgeControl} {...button} onClick={togglePassages}>
              {m.knowledge_block_citation_choose({}, options)}
            </Button>
          )}
          <Button
            className={knowledgeControl}
            {...button}
            onClick={(event) => {
              focus.request(event.currentTarget, event.detail === 0, source.current);
              if (event.detail !== 0) requestAnimationFrame(() => origin.current?.scrollIntoView({ block: 'center' }));
              setView({ state: 'outline' });
            }}
          >
            {search ? m.knowledge_find_return({}, options) : m.knowledge_navigation_outline({}, options)}
          </Button>
        </div>
      )}
    </div>
  );
}
