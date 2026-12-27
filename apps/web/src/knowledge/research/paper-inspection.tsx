import { useLayoutEffect, useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { PassagePreview } from '../passage-preview';
import type { KnowledgePublicDocument, KnowledgeReadRequest } from '../public-read';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { checkSource, duplicate, exactSource, passages, sourceHref, type Source } from './evidence';
import { researchTarget } from './draft';
import { SourcePassage } from './source';

type Selection = { comparison: Source[]; add: (link: string) => void };

function Candidate({
  document,
  current,
  initial,
  peers,
  comparison,
  add,
}: Selection & {
  document: KnowledgePublicDocument;
  current: boolean;
  initial: KnowledgeReadRequest;
  peers: string[];
}) {
  const choices = useMemo(() => passages(document), [document]);
  const requested = initial.citation?.blockId;
  // A verified link can target non-text material. Only carry the block across
  // to another revision when that revision has a visible text choice for it.
  const unmatched = requested && initial.revisionId !== document.revisionId && !choices.some((p) => p.id === requested);
  const [block, setBlock] = useState(unmatched ? undefined : requested);
  const request = exactSource(document, initial.locale, block);
  const preview = block
    ? choices.find((p) => p.id === block)?.text
    : choices
        .slice(0, 3)
        .map((p) => p.text)
        .join(' … ');
  const included = duplicate(comparison, request);
  return (
    <section className="min-w-0 space-y-2 border-t border-border pt-3 text-sm [overflow-wrap:anywhere]">
      <header className="space-y-1">
        <p className="font-semibold">{current ? m.knowledge_live_kind() : m.knowledge_reference_exact()}</p>
        <h3 className="text-base font-medium">
          <a href={sourceHref(request)} rel="noreferrer" target="_blank" className={knowledgeActionLink + ' gap-1'}>
            <bdi>{document.title}</bdi>
            <ExternalLink aria-hidden className="size-4 shrink-0" />
          </a>
        </h3>
        <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
          <time dateTime={document.publishedAt}>
            {new Intl.DateTimeFormat(initial.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
              new Date(document.publishedAt),
            )}
          </time>
          <ResourceIdentifier label={m.knowledge_reference_revisionId()} value={document.revisionId} peers={peers} />
          <bdi>{document.licence}</bdi>
        </p>
      </header>
      {unmatched && <p>{m.knowledge_public_compare_no_text()}</p>}
      {choices.length > 0 && (!requested || unmatched) ? (
        <SourcePassage choices={choices} blockId={block} onSelect={(id) => setBlock(id || undefined)} />
      ) : (
        <p className="text-muted-foreground">
          {block ? (
            <>
              {m.knowledge_public_compare_passage()} · <bdi>{block}</bdi>
            </>
          ) : (
            m.knowledge_reference_whole()
          )}
        </p>
      )}
      {preview ? <PassagePreview text={preview} /> : <p>{m.knowledge_backlinks_empty_preview()}</p>}
      {included ? (
        <p role="status">{m.research_duplicate()}</p>
      ) : (
        <Button type="button" className={knowledgeControl} onClick={() => add(sourceHref(request))}>
          {unmatched && !block ? m.research_version_add_whole() : m.research_add()}
          <span className="sr-only"> · {current ? m.knowledge_live_kind() : m.knowledge_reference_exact()}</span>
        </Button>
      )}
    </section>
  );
}

function Candidates({ request, ...selection }: Selection & { request: KnowledgeReadRequest }) {
  const [result, setResult] = useState<{ chosen: Source; live?: Source }>();
  const [attempt, setAttempt] = useState(0);
  useLayoutEffect(() => {
    let active = true;
    queueMicrotask(async () => {
      if (!active) return;
      const chosen = await checkSource({ request, comment: '' });
      if (!active) return;
      if (!chosen.document || !request.revisionId) return setResult({ chosen });
      const live = await checkSource({
        request: { documentId: request.documentId, revisionId: null, locale: request.locale },
        comment: '',
      });
      if (active) setResult({ chosen, live });
    });
    return () => {
      active = false;
    };
  }, [request, attempt]);
  if (!result) return <p role="status">{m.knowledge_reference_loading()}</p>;
  const { chosen, live } = result;
  const retry = (
    <Button
      type="button"
      variant="outline"
      className={knowledgeControl}
      onClick={() => {
        setResult(undefined);
        setAttempt(attempt + 1);
      }}
    >
      {m.knowledge_retry()}
    </Button>
  );
  if (!chosen.document)
    return (
      <div className="space-y-3">
        <p role="alert">
          {chosen.failure === 'interrupted'
            ? m.knowledge_unavailable()
            : request.revisionId
              ? m.research_missing()
              : m.research_lookup_empty()}
        </p>
        {retry}
      </div>
    );
  const current = !live || !!(live.document && researchTarget(chosen.request, live.document));
  const other = live?.document && live.document.revisionId !== chosen.document.revisionId ? live.document : undefined;
  const peers = [...selection.comparison.map((s) => s.request.revisionId ?? ''), chosen.document.revisionId];
  if (other) peers.push(other.revisionId);
  return (
    <div className="space-y-3">
      {!current && !other && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="status">
          {m.research_version_unknown()} {retry}
        </div>
      )}
      <div className={other ? 'grid gap-5 md:grid-cols-2' : ''}>
        <Candidate {...selection} document={chosen.document} current={current} peers={peers} initial={request} />
        {other && <Candidate {...selection} document={other} current peers={peers} initial={request} />}
      </div>
    </div>
  );
}

export function PaperInspection({
  request,
  close,
  finalFocus,
  ...selection
}: Selection & { request: KnowledgeReadRequest | null; close: () => void; finalFocus: () => HTMLElement | false }) {
  return (
    <ResponsiveDialog
      open={!!request}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      finalFocus={finalFocus}
      title={m.research_lookup_review()}
      description={
        request && (
          <>
            {m.knowledge_reference_documentId()} <bdi dir="ltr">{request.documentId}</bdi>
          </>
        )
      }
      closeLabel={m.editor_workbench_close()}
      className={request?.revisionId ? 'md:max-w-3xl' : ''}
    >
      {request && <Candidates {...selection} request={request} />}
    </ResponsiveDialog>
  );
}
