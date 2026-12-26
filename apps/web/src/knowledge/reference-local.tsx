import { placementLabels } from './placement-labels';
import { documentTextOutsideSpoilers } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import type { KnowledgeOutlinePage } from './navigation';
import type { KnowledgePrivateOperations } from './private-page';
import { referenceCopy } from './reference-copy';
import { parseReferenceTarget, type KnowledgeReferenceTarget } from './reference-model';
import type { ReferenceInspector } from './reference-read';
import { KnowledgeDetails, knowledgeControl, KnowledgeIdentity } from './workspace';

type Page = { parentPlacementId: string | null; cursor: string | null };
const root: Page = { parentPlacementId: null, cursor: null };
type Exact = Extract<KnowledgeReferenceTarget, { kind: 'revision' }>;
type View =
  | { state: 'loading' }
  | { state: 'outline'; page: KnowledgeOutlinePage; request: Page }
  | { state: 'review'; title: string; excerpt: string; target: Exact; request: Page }
  | { state: 'failed'; request: Page };
export type LocalReferenceSource = {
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
  live = false,
  onOpenChange,
}: {
  source: LocalReferenceSource;
  locale: string;
  inspect: ReferenceInspector;
  live?: boolean;
  onChoose: (target: Exact, title: string, excerpt: string) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [view, setView] = useState<View | null>(null);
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
  useLayoutEffect(() => {
    return () => {
      sequence.current++;
      focus.cancel();
    };
  }, [focus]);
  useLayoutEffect(() => {
    if (view?.state !== 'loading') focus.arrive(view ? panel.current : opener.current);
  }, [view, focus]);

  async function read(
    event: MouseEvent<HTMLButtonElement>,
    request: Page,
    target?: Exact | { kind: 'document'; documentId: string },
  ) {
    if (!source.current() || view?.state === 'loading') return;
    const ticket = ++sequence.current;
    const current = () => ticket === sequence.current && source.current();
    focus.request(event.currentTarget, event.detail === 0, current);
    setView({ state: 'loading' });
    try {
      if (!target) {
        const result = await source.read(request);
        if (!current()) return;
        if (result.state === 'retired' || result.state === 'signed-out') return source.retire(result.state);
        if (
          result.state === 'ready' &&
          result.page.notebookId === source.notebookId &&
          result.page.parentPlacementId === request.parentPlacementId &&
          (!request.cursor || result.page.next !== request.cursor)
        ) {
          setView({ state: 'outline', page: result.page, request });
          return;
        }
        setView({ state: 'failed', request: result.state === 'unavailable' ? request : root });
        return;
      }
      const checkedTarget = live ? { kind: 'document' as const, documentId: target.documentId } : target;
      const result = await inspect({ target: checkedTarget, locale, notebookId: source.notebookId });
      if (!current()) return;
      if (result.state === 'retired' || result.state === 'signed-out') return source.retire(result.state);
      if (
        result.state === 'ready' &&
        result.documentId === target.documentId &&
        result.documentId !== source.documentId &&
        (!result.mediaSelection || result.mediaSelection.representation === 'authoring')
      ) {
        const exact = parseReferenceTarget({
          kind: 'revision',
          documentId: result.documentId,
          revisionId: result.revisionId,
          sha256: result.sha256,
        });
        if (exact?.kind === 'revision') {
          // Keep a short reading cue only in the review, never in the authored label.
          const text = documentTextOutsideSpoilers(result.body).join(' … ').trim();
          const excerpt = text.length > 240 ? text.slice(0, 240).trimEnd() + '…' : text;
          if (target.kind === 'document') {
            setView({ state: 'review', title: result.title, excerpt, target: exact, request });
            return;
          }
          if (target.revisionId === exact.revisionId && target.sha256 === exact.sha256) {
            setView(null);
            onChoose(exact, result.title, excerpt);
            return;
          }
        }
      }
    } catch {
      if (!current()) return;
    }
    setView({ state: 'failed', request });
  }

  const placementTitle = placementLabels(view?.state === 'outline' ? view.page.placements : []);
  if (!view)
    return (
      <Button className={knowledgeControl} {...button} ref={opener} onClick={(event) => void read(event, root)}>
        {m.knowledge_reference_local({}, options)}
      </Button>
    );
  return (
    <div
      ref={panel}
      tabIndex={-1}
      role="group"
      aria-labelledby={id}
      className="min-w-0 space-y-3 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
    >
      <p id={id} className="text-sm font-medium">
        {m.knowledge_reference_local({}, options)}
      </p>
      {view.state === 'loading' && <p role="status">{copy.loading}</p>}
      {view.state === 'failed' && <p role="alert">{m.knowledge_reference_localFailed({}, options)}</p>}
      {view.state === 'outline' && (
        <>
          {!view.page.placements.length && <p role="status">{m.knowledge_private_outline_empty({}, options)}</p>}
          <ul className="divide-y divide-border">
            {view.page.placements.map((row) => (
              <li key={row.placementId} className="flex flex-wrap items-center gap-2 py-2">
                <bdi className="min-w-0 flex-1 basis-40">{placementTitle(row)}</bdi>
                {row.documentId !== source.documentId && (
                  <Button
                    className="ui-control-sm text-start leading-snug"
                    size="sm"
                    {...button}
                    aria-label={`${copy.inspect} — ${placementTitle(row)}`}
                    onClick={(event) =>
                      void read(event, view.request, { kind: 'document', documentId: row.documentId })
                    }
                  >
                    {copy.inspect}
                  </Button>
                )}
                <Button
                  className="ui-control-sm text-start leading-snug"
                  size="sm"
                  {...button}
                  aria-label={`${m.knowledge_navigation_children({}, options)} — ${placementTitle(row)}`}
                  onClick={(event) => void read(event, { parentPlacementId: row.placementId, cursor: null })}
                >
                  {m.knowledge_navigation_children({}, options)}
                </Button>
              </li>
            ))}
          </ul>
          {view.page.next && (
            <Button
              className={knowledgeControl}
              {...button}
              onClick={(event) => void read(event, { ...view.request, cursor: view.page.next })}
            >
              {m.knowledge_navigation_more({}, options)}
            </Button>
          )}
        </>
      )}
      {view.state === 'review' && (
        <>
          <p>
            <bdi>{view.title}</bdi>
          </p>
          {view.excerpt && (
            <blockquote dir="auto" className="border-s-2 border-border ps-3 text-sm leading-relaxed">
              {view.excerpt}
            </blockquote>
          )}
          <KnowledgeDetails label={copy.details}>
            <dl className="space-y-2">
              <KnowledgeIdentity locale={locale} label={copy.documentId} value={view.target.documentId} />
              <KnowledgeIdentity locale={locale} label={copy.revisionId} value={view.target.revisionId} />
              <KnowledgeIdentity locale={locale} label={copy.digest} value={view.target.sha256} />
            </dl>
          </KnowledgeDetails>
          <Button
            className={knowledgeControl}
            {...button}
            onClick={(event) => void read(event, view.request, view.target)}
          >
            {live ? m.knowledge_reference_liveConfirm({}, options) : m.knowledge_reference_localConfirm({}, options)}
          </Button>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {(view.state === 'review' || view.state === 'failed') && (
          <Button className={knowledgeControl} {...button} onClick={(event) => void read(event, view.request)}>
            {m.knowledge_navigation_outline({}, options)}
          </Button>
        )}
        {view.state === 'outline' && (view.request.parentPlacementId || view.request.cursor) && (
          <Button className={knowledgeControl} {...button} onClick={(event) => void read(event, root)}>
            {m.knowledge_navigation_root({}, options)}
          </Button>
        )}
        <Button
          className={knowledgeControl}
          {...button}
          onClick={(event) => {
            sequence.current++;
            focus.request(event.currentTarget, event.detail === 0, source.current);
            setView(null);
          }}
        >
          {m.knowledge_reference_localClose({}, options)}
        </Button>
      </div>
    </div>
  );
}
