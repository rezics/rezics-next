import { documentTextOutsideSpoilers, type DocumentSnapshot } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { compareIndexedBlocks } from './block-comparison';
import { knowledgeExactHref, type KnowledgePublicDocument, type KnowledgeReadState } from './public-read';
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

function compare(selected: KnowledgePublicDocument, current: KnowledgePublicDocument) {
  const { pairs } = compareIndexedBlocks(passages(selected.body), passages(current.body));
  return { current, changes: pairs.filter((pair) => pair.difference > 0) };
}

export function PublicComparison({
  selected,
  locale,
  blockId,
  read,
  onSourceLost,
}: {
  selected: KnowledgePublicDocument;
  locale: string;
  blockId: string | undefined;
  read: (exact: boolean) => Promise<KnowledgeReadState>;
  onSourceLost: () => void;
}) {
  const [result, setResult] = useState<ReturnType<typeof compare> | 'pending' | 'failed' | null>(null);
  const [index, setIndex] = useState(0);
  const sequence = useRef(0);
  useLayoutEffect(() => {
    setResult(null);
    return () => {
      sequence.current++;
    };
  }, [selected]);
  async function open() {
    const attempt = ++sequence.current;
    setResult('pending');
    try {
      const live = await read(false);
      if (attempt !== sequence.current) return;
      if (live.state === 'denied' || live.state === 'not-found') return onSourceLost();
      if (live.state !== 'ready' || live.document.documentId !== selected.documentId) return setResult('failed');
      // A later publication need not preserve an old selection across withdrawal and republication.
      const pinned =
        live.document.publicationId === selected.publicationId && live.document.revisionId === selected.revisionId
          ? live
          : await read(true);
      if (attempt !== sequence.current) return;
      if (pinned.state === 'denied' || pinned.state === 'not-found') return onSourceLost();
      if (pinned.state !== 'ready') return setResult('failed');
      const exact = pinned.document;
      if (
        exact.documentId !== selected.documentId ||
        exact.publicationId !== selected.publicationId ||
        exact.revisionId !== selected.revisionId ||
        exact.sourceSha256 !== selected.sourceSha256 ||
        exact.sha256 !== selected.sha256 ||
        // A copied source can be withdrawn independently of this document's canonical bytes.
        JSON.stringify(exact.provenance ?? null) !== JSON.stringify(selected.provenance ?? null) ||
        JSON.stringify(exact.references ?? []) !== JSON.stringify(selected.references ?? [])
      )
        return onSourceLost();
      const comparison = compare(exact, live.document);
      setIndex(Math.max(0, comparison.changes.findIndex((pair) => pair.id === blockId)));
      setResult(comparison);
    } catch {
      if (attempt === sequence.current) setResult('failed');
    }
  }
  const ready = result && typeof result === 'object' ? result : null;
  const pair = ready?.changes[index];
  return (
    <section className="min-w-0 space-y-3 border-t border-border pt-4">
      <Button
        type="button"
        variant="outline"
        className={knowledgeControl}
        aria-expanded={!!result}
        onClick={() => {
          if (!result || result === 'failed') void open();
          else {
            sequence.current++;
            setResult(null);
          }
        }}
      >
        {!result ? m.knowledge_public_compare() : result === 'failed' ? m.knowledge_retry() : m.guide_close_compare()}
      </Button>
      <div role="status" className="text-sm">
        {result === 'pending' && m.knowledge_preparing()}
        {result === 'failed' && m.knowledge_unavailable()}
        {ready &&
          (pair
            ? m.rwkbblocks_difference({ current: index + 1, total: ready.changes.length })
            : m.knowledge_public_compare_match())}
      </div>
      {ready && (
        <>
          <p className="text-sm text-muted-foreground">{m.knowledge_public_compare_scope()}</p>
          {pair && (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                disabled={!index}
                onClick={() => setIndex(index - 1)}
              >
                {m.knowledge_public_compare_previous()}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={knowledgeControl}
                disabled={index + 1 >= ready.changes.length}
                onClick={() => setIndex(index + 1)}
              >
                {m.rwkbblocks_next()}
              </Button>
              {pair.reordered && <span className="text-sm">{m.rwkbblocks_order()}</span>}
            </div>
          )}
          <div className="grid min-w-0 gap-4 sm:grid-cols-2" key={index}>
            {([selected, ready.current] as const).map((side, i) => {
              const entry = i === 0 ? pair?.left : pair?.right;
              const href = knowledgeExactHref(locale, side.documentId, side.revisionId, {
                sha256: side.sourceSha256,
                publicationId: side.publicationId,
                ...(entry && pair && pair.id.length <= 256 ? { blockId: pair.id } : {}),
              });
              return (
                <div className="min-w-0 space-y-2" key={i}>
                  <h3 className="font-medium">{i === 0 ? m.knowledge_exact_kind() : m.knowledge_live_kind()}</h3>
                  <a href={href} className={knowledgeLink}>
                    {side.title}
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
        </>
      )}
    </section>
  );
}
