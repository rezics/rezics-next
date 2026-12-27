import { Button } from '@rezics/ui/shadcn/button';
import { ExternalLink } from 'lucide-react';
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import type { KnowledgeReadRequest } from '../public-address';
import { publicPasteOrigin } from '../reference-paste';
import { publicSource, sourceHref } from '../research/evidence';
import { SourceLookup } from '../research/lookup';
import { KnowledgeDetails, knowledgeActionLink, knowledgeControl } from '../workspace';
import { inspectPair, type Entry, type PublicationPair } from './publications';
import { PublicationLine } from './reading';

function Pair({ pair, live }: { pair: PublicationPair; live: boolean }) {
  const { selected, candidate, changes, same } = pair;
  const [index, setIndex] = useState(0);
  const difference = changes?.[index];
  const tools = useRef<HTMLDivElement>(null);
  const sides = same ? [selected] : [selected, candidate];
  const revisions = sides.flatMap((note) => (note.summary ? [note.request.revisionId!] : []));
  const publications = sides.flatMap((note) => (note.summary ? [note.request.citation!.publicationId!] : []));
  const old = selected.request;
  const next = candidate.request;
  const reissued =
    candidate.summary &&
    old.documentId === next.documentId &&
    old.revisionId === next.revisionId &&
    (old.citation?.publicationId ?? selected.expected) &&
    (old.citation?.publicationId ?? selected.expected) !== next.citation?.publicationId;
  function move(offset: number) {
    setIndex(index + offset);
    tools.current?.focus({ preventScroll: true });
    tools.current?.scrollIntoView({ block: 'center' });
  }
  if (selected.failure === 'interrupted' && candidate.failure === 'interrupted')
    return <p role="status">{m.knowledge_unavailable()}</p>;

  return (
    <>
      {same && <p role="status">{live ? m.knowledge_series_same() : m.knowledge_publication_unchanged()}</p>}
      {reissued && <p role="status">{m.knowledge_series_reissued()}</p>}
      {changes && (
        <div ref={tools} tabIndex={-1} className="space-y-2 text-sm focus-visible:outline-2 focus-visible:outline-ring">
          <div className="flex flex-wrap items-center gap-2">
            <strong>
              {difference
                ? m.rwkbblocks_difference({ current: index + 1, total: changes.length })
                : m.knowledge_public_compare_match()}
            </strong>
            {difference?.reordered && <span>{m.rwkbblocks_order()}</span>}
            {index > 0 && (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => move(-1)}>
                {m.knowledge_public_compare_previous()}
              </Button>
            )}
            {index + 1 < changes.length && (
              <Button type="button" variant="outline" className={knowledgeControl} onClick={() => move(1)}>
                {m.rwkbblocks_next()}
              </Button>
            )}
          </div>
          <p className="leading-relaxed text-muted-foreground">{m.knowledge_series_comparison()}</p>
        </div>
      )}
      <div
        className={'grid min-w-0 gap-4 border-y border-border py-3 sm:gap-5 sm:py-4 ' + (same ? '' : 'sm:grid-cols-2')}
      >
        {sides.map(({ request, summary, failure }, i) => {
          const block = i === 0 ? difference?.left : difference?.right;
          return (
            <section key={i} className="min-w-0 space-y-1 sm:space-y-2">
              <h2 className="text-sm font-medium text-muted-foreground">
                {i === 0
                  ? m.knowledge_series_selected()
                  : live
                    ? m.knowledge_live_kind()
                    : m.knowledge_reference_repair_new()}
              </h2>
              {summary ? (
                <>
                  <a
                    className={knowledgeActionLink + ' gap-1 text-lg font-semibold'}
                    href={sourceHref(request)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <bdi>{summary.title}</bdi>
                    <ExternalLink aria-hidden className="size-4 shrink-0" />
                  </a>
                  <div>
                    <PublicationLine
                      publishedAt={summary.publishedAt}
                      request={request}
                      peers={revisions}
                      publications={publications}
                    />
                  </div>
                  {difference ? (
                    block ? (
                      <>
                        <p className="text-sm text-muted-foreground">
                          {m.rwkbblocks_position({ position: block.position })}
                          {(!difference.left || !difference.right) && <> · {m.knowledge_history_only_here()}</>}
                        </p>
                        <p
                          dir="auto"
                          tabIndex={0}
                          className="max-h-52 overflow-auto whitespace-pre-wrap leading-relaxed"
                        >
                          {block.block.join(' … ')}
                        </p>
                      </>
                    ) : (
                      <p className="text-sm">{m.knowledge_series_absent_block()}</p>
                    )
                  ) : (
                    summary.excerpt && (
                      <p className="leading-relaxed">
                        <bdi>{summary.excerpt}</bdi>
                      </p>
                    )
                  )}
                </>
              ) : (
                <p className="leading-relaxed">
                  {failure === 'interrupted'
                    ? m.knowledge_unavailable()
                    : i === 1 && live
                      ? m.knowledge_series_absent()
                      : m.research_missing()}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}

export function Replacement({
  entries,
  index,
  finish,
}: {
  entries: Entry[];
  index: number;
  finish: (replacement?: KnowledgeReadRequest) => void;
}) {
  const entry = entries[index]!;
  const { documentId, locale } = entry.request;
  const [proposal, setProposal] = useState<KnowledgeReadRequest>({ documentId, locale, revisionId: null });
  const [pair, setPair] = useState<PublicationPair>();
  const [notice, setNotice] = useState('');
  const sequence = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const live = proposal.documentId === documentId && !proposal.revisionId;

  async function check(request: KnowledgeReadRequest, previous?: string, confirm = false) {
    const id = ++sequence.current;
    setProposal(request);
    setPair(undefined);
    setNotice('');
    const result = await inspectPair(entry, request, () => id === sequence.current);
    if (!result || id !== sequence.current) return;
    if (confirm && result.identity === previous && result.candidate.summary) {
      finish(result.candidate.request);
      return;
    }
    if (previous && previous !== result.identity) setNotice(m.knowledge_series_stale());
    setPair(result);
  }
  const refresh = useEffectEvent(() => void check(proposal, pair?.identity));
  useLayoutEffect(() => {
    refresh();
    const recheck = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', recheck);
    return () => {
      sequence.current++;
      document.removeEventListener('visibilitychange', recheck);
    };
  }, []);
  useLayoutEffect(() => {
    const heading = panel.current?.querySelector('h1');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView({ block: 'center' });
  }, [pair]);

  function choose(link: string, reject: (message: string) => void = setNotice) {
    if (!pair) return false;
    const request = publicSource(link, publicPasteOrigin(link), locale);
    if (!request || entries.some((row, i) => i !== index && row.request.documentId === request.documentId)) {
      reject(request ? m.knowledge_series_duplicate() : m.research_invalid());
      return false;
    }
    void check(request);
    return true;
  }

  const allowed = pair?.candidate.summary && !pair.same && pair.selected.failure !== 'interrupted';
  return (
    <section
      ref={panel}
      className="mx-auto w-full min-w-0 max-w-3xl space-y-3 [overflow-wrap:anywhere] sm:space-y-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented) finish();
      }}
    >
      <PageHeading
        tabIndex={-1}
        className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        {m.knowledge_series_check_title({ position: index + 1 })}
      </PageHeading>
      {notice && <p role="alert">{notice}</p>}
      {pair ? <Pair pair={pair} live={live} /> : <p role="status">{m.knowledge_publication_preview_loading()}</p>}
      {allowed && (
        <p className="max-w-prose leading-relaxed">{m.knowledge_series_consequence({ position: index + 1 })}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className={knowledgeControl} onClick={() => finish()}>
          {m.knowledge_series_keep()}
        </Button>
        {pair && allowed && (
          <Button type="button" className={knowledgeControl} onClick={() => void check(proposal, pair.identity, true)}>
            {m.knowledge_series_replace({ position: index + 1 })}
          </Button>
        )}
        {pair && (pair.selected.failure || pair.candidate.failure || pair.same) && (
          <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => void check(proposal)}>
            {m.knowledge_retry()}
          </Button>
        )}
      </div>
      <KnowledgeDetails label={m.knowledge_series_another()}>
        <SourceLookup onAdd={choose} busy={!pair} action={m.knowledge_reference_repair_preview()} />
      </KnowledgeDetails>
    </section>
  );
}
