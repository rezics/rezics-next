import { knowledgeVisitHref } from './discovery-visit';
import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useReaderVisit } from '../reader/lifetime';
import { compareIndexedBlocks } from './block-comparison';
import {
  knowledgeCitationHref,
  knowledgePublicDisclosure,
  readKnowledgeDocument,
  type KnowledgePublicDocument,
  type KnowledgePublicProvenance,
  type KnowledgeReadState,
} from './public-read';
import { referenceBlock } from './reference-model';
import { knowledgeControl, knowledgeLink } from './workspace';

// Compare only visible runs. Never compare a spoiler's underlying bytes, even to count differences.
function passages(body: DocumentSnapshot) {
  const index = new Map<string, { block: string[]; position: number }>();
  for (const [i, node] of (body.doc.content ?? []).entries()) {
    const id = node.attrs?.id;
    if (typeof id !== 'string' || node.type === 'footnoteDefinition') continue;
    const block = documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [node] } });
    if (block.length) index.set(id, { block, position: i + 1 });
  }
  return index;
}

function side({ documentId, revisionId, publicationId, sourceSha256, title, language, publishedAt }: KnowledgePublicDocument) {
  return { documentId, revisionId, publicationId, sourceSha256, title, language, publishedAt };
}

export function compareVisibleBlocks(selected: DocumentSnapshot, current: DocumentSnapshot) {
  return compareIndexedBlocks(passages(selected), passages(current)).pairs;
}

export function comparePublicText(selected: KnowledgePublicDocument, current: KnowledgePublicDocument, blockId: string | undefined) {
  const pairs = compareVisibleBlocks(selected.body, current.body);
  const cited = pairs.find((pair) => pair.id === blockId);
  return {
    selected: side(selected),
    current: side(current),
    changes: pairs.filter((pair) => pair.difference > 0),
    cited: cited?.left ? cited : undefined,
  };
}

/** Only a recorded public origin or an explicitly inspected public citation may supply this address. */
export function PrivateSourceComparison({
  source,
  locale,
  citation,
}: {
  source: KnowledgePublicProvenance;
  locale: string;
  citation?: { blockId: string | undefined; bodyDigest: string; onSourceLost: () => void };
}) {
  const visit = useReaderVisit(
    JSON.stringify([source.documentId, source.revisionId, source.sourceSha256, source.publicationId, citation?.blockId]),
    locale,
    getLocale,
  );
  if (!visit.isCurrent()) return null;
  return (
    <PublicComparison
      selected={source}
      locale={locale}
      blockId={citation?.blockId}
      {...(citation ? { inspectedDigest: citation.bodyDigest, onSourceLost: citation.onSourceLost } : {})}
      read={async (pinned) => {
        if (!visit.isCurrent()) return { state: 'unavailable', status: 409 };
        const result = await readKnowledgeDocument({
          data: {
            documentId: source.documentId,
            revisionId: pinned ? source.revisionId : null,
            locale,
            ...(pinned ? { citation: { sha256: source.sourceSha256, publicationId: source.publicationId } } : {}),
          },
        });
        return visit.isCurrent() ? result : { state: 'unavailable', status: 409 };
      }}
    />
  );
}

export function PublicComparison({
  selected,
  subjectReturn,
  locale,
  blockId,
  inspectedDigest,
  read,
  onSourceLost,
}: {
  selected: KnowledgePublicDocument | KnowledgePublicProvenance;
  subjectReturn?: string | undefined;
  locale: string;
  blockId: string | undefined;
  inspectedDigest?: string;
  read: (exact: boolean) => Promise<KnowledgeReadState>;
  onSourceLost?: () => void;
}) {
  const [result, setResult] = useState<ReturnType<typeof comparePublicText> | 'pending' | 'failed' | 'lost' | null>(null);
  const fromEditor = !('body' in selected);
  const options = { locale: locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  // A cited passage is a destination even when every difference is elsewhere.
  const [index, setIndex] = useState<number | null>(null);
  const status = useRef<HTMLDivElement>(null);
  function show(next: number | null) {
    setIndex(next);
    status.current?.focus({ preventScroll: true });
    status.current?.scrollIntoView({ block: 'center' });
  }
  const sequence = useRef(0);
  useLayoutEffect(() => {
    setResult(null);
    return () => {
      sequence.current++;
    };
  }, [selected, locale, blockId, inspectedDigest]);
  function sourceLost() {
    setResult('lost');
    onSourceLost?.();
  }
  async function open() {
    const attempt = ++sequence.current;
    setResult('pending');
    try {
      const live = await read(false);
      if (attempt !== sequence.current) return;
      if (live.state === 'denied' || live.state === 'not-found') return sourceLost();
      if (live.state !== 'ready' || live.document.documentId !== selected.documentId) return setResult('failed');
      // A later publication need not preserve an old selection across withdrawal and republication.
      const pinned =
        live.document.publicationId === selected.publicationId && live.document.revisionId === selected.revisionId
          ? live
          : await read(true);
      if (attempt !== sequence.current) return;
      if (pinned.state === 'denied' || pinned.state === 'not-found') return sourceLost();
      if (pinned.state !== 'ready') return setResult('failed');
      const exact = pinned.document;
      if (
        exact.documentId !== selected.documentId ||
        exact.publicationId !== selected.publicationId ||
        exact.revisionId !== selected.revisionId ||
        exact.sourceSha256 !== selected.sourceSha256 ||
        (inspectedDigest !== undefined && exact.sha256 !== inspectedDigest) ||
        (blockId !== undefined && !referenceBlock(exact.body, blockId)) ||
        ('body' in selected && knowledgePublicDisclosure(exact) !== knowledgePublicDisclosure(selected))
      )
        return sourceLost();
      const comparison = comparePublicText(exact, live.document, blockId);
      setIndex(blockId === undefined ? 0 : null);
      setResult(comparison);
    } catch {
      if (attempt === sequence.current) setResult('failed');
    }
  }
  const ready = result && typeof result === 'object' ? result : null;
  const pair = index === null ? ready?.cited : ready?.changes[index];
  const difference = pair?.difference ?? 0;
  return (
    <section className="min-w-0 space-y-3 border-t border-border pt-4">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className={knowledgeControl}
        aria-expanded={!!result}
        onClick={() => {
          if (!result || result === 'failed' || result === 'lost') void open();
          else {
            sequence.current++;
            setResult(null);
          }
        }}
      >
        {!result
          ? fromEditor && !inspectedDigest
            ? m.gapcite_compare({}, options)
            : m.knowledge_public_compare({}, options)
          : result === 'failed' || result === 'lost'
            ? m.knowledge_retry({}, options)
            : m.guide_close_compare({}, options)}
      </Button>
      <div ref={status} role="status" tabIndex={-1} className="text-sm focus-visible:outline-2 focus-visible:outline-ring">
        {result === 'pending' && m.knowledge_preparing()}
        {result === 'failed' && m.knowledge_unavailable()}
        {result === 'lost' && fromEditor && m.gapcite_missing({}, options)}
        {ready && (
          <>
            {blockId !== undefined && (index === null || pair?.id === blockId) && (
              <strong className="block">{m.knowledge_public_compare_passage({}, options)}</strong>
            )}
            {index === null && !pair
              ? m.knowledge_public_compare_no_text({}, options)
              : difference
                ? m.rwkbblocks_difference({ current: difference, total: ready.changes.length })
                : m.knowledge_public_compare_match()}
          </>
        )}
      </div>
      {ready && (
        <>
          <p className="text-sm text-muted-foreground">
            {fromEditor ? m.gapcite_scope({}, options) : m.knowledge_public_compare_scope({}, options)}
          </p>
          {ready.changes.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {blockId !== undefined && index !== null && pair?.id !== blockId && (
                <Button type="button" variant="outline" className={knowledgeControl} onClick={() => show(null)}>
                  {m.knowledge_reference_return_passage({}, options)}
                </Button>
              )}
              {difference > 1 && (
                <Button type="button" variant="outline" className={knowledgeControl} onClick={() => show(difference - 2)}>
                  {m.knowledge_public_compare_previous()}
                </Button>
              )}
              {difference < ready.changes.length && (
                <Button type="button" variant="outline" className={knowledgeControl} onClick={() => show(difference)}>
                  {difference ? m.rwkbblocks_next() : m.rwkbblocks_first()}
                </Button>
              )}
              {pair?.reordered && <span className="text-sm">{m.rwkbblocks_order()}</span>}
            </div>
          )}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2" key={index ?? 'cited'}>
            {([ready.selected, ready.current] as const).map((side, i) => {
              const entry = i === 0 ? pair?.left : pair?.right;
              const anchor = entry ? pair?.id : undefined;
              const href = knowledgeCitationHref(locale, side, anchor && anchor.length <= 256 ? anchor : undefined);
              return (
                <div className="min-w-0 space-y-2" key={i}>
                  <h3 className="font-medium">{i === 0 ? m.knowledge_exact_kind() : m.knowledge_live_kind()}</h3>
                  <a
                    href={knowledgeVisitHref(href, subjectReturn)}
                    className={knowledgeLink}
                    {...(fromEditor ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  >
                    {side.title}
                    {fromEditor && <span className="sr-only"> {m.revision_history_new_tab({}, options)}</span>}
                  </a>
                  <time className="block text-sm text-muted-foreground" dateTime={side.publishedAt}>
                    {new Date(side.publishedAt).toLocaleString(locale)}
                  </time>
                  {entry && (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {m.rwkbblocks_position({ position: entry.position })}
                        {(!pair?.left || !pair.right) && <> · {m.knowledge_history_only_here()}</>}
                      </p>
                      <p
                        lang={side.language ?? undefined}
                        dir="auto"
                        tabIndex={0}
                        className="max-h-64 overflow-auto whitespace-pre-wrap text-sm leading-relaxed"
                      >
                        {entry.block.join(' … ')}
                      </p>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {fromEditor && (
            <Button
              type="button"
              variant="outline"
              className={knowledgeControl}
              onClick={(event) => {
                setResult(null);
                if (event.detail === 0) trigger.current?.focus();
                else trigger.current?.scrollIntoView?.({ block: 'nearest' });
              }}
            >
              {m.guide_close_compare({}, options)}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
