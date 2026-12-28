import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import type { identifierPreview } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import type { KnowledgeReadRequest } from '../public-read';
import { sharedSourceLimit } from '../public-reference';
import { PassagePreview } from '../passage-preview';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { checkSource, duplicate, passages, sourceHref, type Source } from './evidence';
import { checkCitation, type CitationCheck } from './citation-check';
import { CitationContext, type CloseTrail, type PairFailure } from './citation-context';
import { currentIndex, VersionStatus } from './versions';
import { ReferenceResults, type Position } from './reference-results';

const limit = 4;
type RevisionLabel = ReturnType<typeof identifierPreview>;
type Place = { preview?: RevisionLabel | undefined; request?: KnowledgeReadRequest | undefined; position: Position };
const first = { page: 1, query: '' };

function Reading({
  source,
  sources,
  add,
  preview,
  comparing,
}: {
  preview: RevisionLabel | undefined;
  source: Source;
  sources: Source[];
  add: () => void;
  comparing: boolean;
}) {
  const { document, request } = source;
  const choices = useMemo(() => (document ? passages(document) : []), [document]);
  if (!document) return null;
  const block = request.citation?.blockId;
  const text = block
    ? choices.find((p) => p.id === block)?.text
    : choices
        .slice(0, 3)
        .map((p) => p.text)
        .join(' … ');
  return (
    <section className="max-w-2xl space-y-2">
      <h3 className="text-lg font-semibold">
        <a className={knowledgeActionLink + ' gap-1'} href={sourceHref(request)} rel="noreferrer" target="_blank">
          <bdi>{document.title}</bdi>
          <ExternalLink aria-hidden className="size-4 shrink-0" />
        </a>
      </h3>
      <p className="text-sm text-muted-foreground">
        <time dateTime={document.publishedAt}>{document.publishedAt.slice(0, 10)}</time>
        {' · '}
        <ResourceIdentifier value={document.revisionId} preview={preview} label={m.knowledge_reference_revisionId()} />
        {' · '}
        <bdi>{block ?? m.knowledge_reference_whole()}</bdi>
      </p>
      {text ? <PassagePreview text={text} /> : <p className="text-sm">{m.knowledge_backlinks_empty_preview()}</p>}
      {duplicate(sources, request) ? (
        <p className="text-sm">{m.research_duplicate()}</p>
      ) : sources.length >= sharedSourceLimit ? (
        !comparing && <p className="text-sm">{m.research_version_full()}</p>
      ) : (
        <Button type="button" className={knowledgeControl} onClick={add}>
          {m.research_add()}
        </Button>
      )}
    </section>
  );
}

// History contains only coordinates. A return replaces the current inspection with
// a new anonymous read of the saved pin, never a previous document or edge label.
export function ReferenceTrail({
  sources,
  refresh,
  close,
}: {
  sources: Source[];
  refresh: () => Promise<void>;
  close: CloseTrail;
}) {
  const [history, setHistory] = useState<Place[]>([]);
  const [preview, setPreview] = useState<RevisionLabel>();
  const [position, setPosition] = useState<Position>(first);
  const [current, setCurrent] = useState<Source | null>(null);
  const [check, setCheck] = useState<CitationCheck>();
  const [pairFailure, setPairFailure] = useState<PairFailure>();
  const [pending, setPending] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const focus = useRef<string | null | undefined>(null);
  const visit = useRef(0);
  const displayed = useMemo(() => (current ? [current] : sources), [current, sources]);
  useLayoutEffect(
    () => () => {
      visit.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    if (!panel.current || pending || focus.current === undefined) return;
    const control = Array.from(panel.current.querySelectorAll<HTMLElement>('[data-trace]')).find(
      (item) => item.dataset.trace === focus.current,
    );
    const target = control ?? panel.current;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: control ? 'center' : 'start' });
    focus.current = undefined;
  });
  async function show(previous: Place[], place: Place, inspect = false) {
    const id = ++visit.current;
    setPending(true);
    setCurrent(null);
    setCheck(undefined);
    setPairFailure(undefined);
    setHistory(previous);
    setPosition(place.position);
    setPreview(place.preview);
    const result = place.request ? await checkSource({ request: place.request, comment: '' }) : null;
    if (!place.request) await refresh();
    if (visit.current !== id) return;
    if (inspect && result?.document) {
      const context = await checkCitation(result, previous.at(-1)?.request, sources);
      if (visit.current !== id) return;
      setCheck(context);
    }
    setCurrent(result);
    focus.current = inspect ? null : (place.position.focus ?? null);
    setPending(false);
  }
  function compare() {
    if (current) void show(history, { request: current.request, preview, position }, true);
  }
  function back() {
    if (pending) return;
    const parent = history.at(-1);
    if (parent) void show(history.slice(0, -1), parent);
    else close();
  }
  return (
    <section
      ref={panel}
      tabIndex={-1}
      className="scroll-mt-20 space-y-5 outline-none"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !(event.target instanceof HTMLInputElement)) {
          event.preventDefault();
          back();
        }
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{m.research_trace_title()}</h2>
        <Button className={knowledgeControl} variant="outline" onClick={() => close()}>
          {m.research_trace_return()}
        </Button>
      </div>
      {history.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button className={knowledgeControl} variant="ghost" disabled={pending} onClick={back}>
            <ArrowLeft aria-hidden /> {m.research_trace_back()}
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            {history.length} / {limit}
          </span>
        </div>
      )}
      {pending ? (
        <p role="status">{m.knowledge_reference_loading()}</p>
      ) : pairFailure ? (
        <div className="space-y-3">
          <p role="alert">{pairFailure === 'interrupted' ? m.knowledge_unavailable() : m.research_pair_changed()}</p>
          <Button className={knowledgeControl} onClick={compare}>
            {m.knowledge_retry()}
          </Button>
        </div>
      ) : current?.failure ? (
        <div className="space-y-3">
          <p role="alert">{current.failure === 'missing' ? m.research_missing() : m.knowledge_unavailable()}</p>
          {current.failure === 'interrupted' && (
            <Button
              className={knowledgeControl}
              onClick={() => void show(history, { request: current.request, preview, position })}
            >
              {m.knowledge_retry()}
            </Button>
          )}
        </div>
      ) : (
        <>
          {current ? (
            <div className={check ? 'grid gap-6 md:grid-cols-2' : ''}>
              <div className="min-w-0 space-y-3">
                <Reading
                  comparing={!!check}
                  preview={preview}
                  source={current}
                  sources={sources}
                  add={() => close(current.request)}
                />
                {check ? (
                  <VersionStatus
                    version={check.version}
                    request={current.request}
                    revisionPeers={[current.request.revisionId!]}
                    included={currentIndex(sources, current.request, check.version) !== -1}
                    onAdd={sources.length < sharedSourceLimit ? close : undefined}
                  />
                ) : (
                  <Button className={knowledgeControl} variant="outline" onClick={compare}>
                    {m.research_pair_compare()}
                  </Button>
                )}
              </div>
              {check && (
                <CitationContext
                  check={check}
                  sources={sources}
                  request={current.request}
                  close={close}
                  retry={compare}
                  onFailure={(reason) => {
                    setPairFailure(reason);
                    setCheck(undefined);
                    setCurrent({ request: current.request, comment: '' });
                    focus.current = null;
                  }}
                />
              )}
            </div>
          ) : (
            <div className="max-w-2xl space-y-2 text-sm">
              <p>{m.research_trace_hint()}</p>
              {sources.some((source) => source.failure) && <p role="alert">{m.research_incomplete()}</p>}
            </div>
          )}
          {history.length === limit ? (
            <p>{m.research_trace_limit()}</p>
          ) : (
            <ReferenceResults
              sources={displayed}
              reading={current?.request}
              position={position}
              move={(next) => {
                if (next.page !== position.page && next.query === position.query) focus.current = null;
                setPosition(next);
              }}
              follow={({ key, request }, nextPreview) => {
                if (!request) return;
                void show([...history, { request: current?.request, preview, position: { ...position, focus: key } }], {
                  request,
                  preview: nextPreview,
                  position: first,
                });
              }}
            />
          )}
        </>
      )}
    </section>
  );
}
