import { useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identifierPreview, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { sameKnowledgeRequest, type KnowledgeReadRequest } from '../public-read';
import { referenceCopy } from '../reference-copy';
import { KnowledgeDetails, knowledgeActionLink, knowledgeControl } from '../workspace';
import { sourceHref, type Source } from './evidence';
import { referenceIndex, type ReferenceGroup } from './reference-index';

export type Position = { page: number; query: string; focus?: string };
const size = 6;

function Origin({
  item,
  peers,
  distinguish,
}: {
  item: ReferenceGroup['occurrences'][number];
  peers: string[];
  distinguish: boolean;
}) {
  const { title, role, origin, passage } = item;
  return (
    <div className="text-sm">
      <a className={knowledgeActionLink + ' gap-1'} href={sourceHref(origin)} target="_blank" rel="noreferrer">
        <bdi>{title}</bdi>
        <ExternalLink aria-hidden className="size-4 shrink-0" />
      </a>
      <p className="text-muted-foreground">
        <bdi dir="ltr" className="font-mono text-xs">
          {shortenIdentifier(origin.revisionId!, peers)}
        </bdi>
        {' · '}
        <bdi>{origin.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
        {' · '}
        {referenceCopy(origin.locale).roles[role]}
        {distinguish && item.label && (
          <>
            {' '}
            · <bdi>{item.label}</bdi>
          </>
        )}
      </p>
      {passage && (
        <p dir="auto" className="mt-1 leading-relaxed">
          {passage.excerpt}
        </p>
      )}
    </div>
  );
}

export function ReferenceResults({
  sources,
  reading,
  position,
  move,
  follow,
}: {
  sources: Source[];
  reading: KnowledgeReadRequest | undefined;
  position: Position;
  move: (position: Position) => void;
  follow: (group: ReferenceGroup, preview: ReturnType<typeof identifierPreview>) => void;
}) {
  const groups = useMemo(() => referenceIndex(sources), [sources]);
  const peers = groups.flatMap(({ request, occurrences }) => [
    request?.revisionId ?? '',
    ...occurrences.map(({ origin }) => origin.revisionId!),
  ]);
  const query = position.query.trim().toLocaleLowerCase();
  const hits = new Map<string, boolean>();
  function matchesText(value?: string) {
    if (!value) return false;
    if (!hits.has(value)) hits.set(value, value.includes(query));
    return hits.get(value);
  }
  const matches = groups.filter(
    ({ request, occurrences }) =>
      !query ||
      [request?.revisionId, request?.citation?.blockId].some((value) => value?.toLocaleLowerCase().includes(query)) ||
      occurrences.some(
        ({ label, title, origin, passage }) =>
          matchesText(passage?.folded) ||
          [label, title, origin.revisionId, origin.citation?.blockId].some((value) =>
            value?.toLocaleLowerCase().includes(query),
          ),
      ),
  );
  const pages = Math.ceil(matches.length / size);
  const page = Math.min(position.page, pages) || 1;
  const start = (page - 1) * size;
  const missing = matches.filter(({ request }) => !request).length;
  if (!groups.length) return <p className="text-sm text-muted-foreground">{m.research_trace_empty()}</p>;
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">
          {m.knowledge_reference_title()}{' '}
          <span className="font-normal tabular-nums text-muted-foreground">{matches.length}</span>
        </h3>
        {(groups.length > size || position.query) && (
          <Input
            type="search"
            maxLength={128}
            autoComplete="off"
            className="max-w-sm"
            value={position.query}
            aria-label={m.research_trace_search()}
            placeholder={m.research_trace_search()}
            onChange={(e) => move({ page: 1, query: e.target.value })}
          />
        )}
      </div>
      {!!missing && <p className="text-sm text-muted-foreground">{m.research_trace_gaps({ count: missing })}</p>}
      {!matches.length && <p role="status">{m.editor_workbench_no_matches()}</p>}
      <ul>
        {matches.slice(start, start + size).map((group) => {
          const { request, occurrences, key } = group;
          const labels = [...new Set(occurrences.map(({ label }) => label).filter(Boolean))];
          // The open passage already shows its authoring revision and text.
          const only = occurrences.length === 1 ? occurrences[0] : undefined;
          const here = reading && only && sameKnowledgeRequest(only.origin, reading) ? only : null;
          const action = request && (
            <Button
              type="button"
              className={knowledgeControl}
              variant="outline"
              data-trace={key}
              onClick={() => follow(group, identifierPreview(request.revisionId!, peers))}
            >
              {m.research_trace_read()}
              <span className="sr-only">
                {labels[0]} {shortenIdentifier(request.revisionId!, peers)} {request.citation?.blockId}
              </span>
            </Button>
          );
          const origins = occurrences.map((item, index) => (
            <Origin key={index} item={item} peers={peers} distinguish={labels.length > 1} />
          ));
          return (
            <li
              key={key}
              className={
                'grid min-w-0 gap-x-8 gap-y-2 border-t border-border py-4 ' +
                (here ? 'max-w-2xl md:grid-cols-[minmax(0,1fr)_auto]' : 'md:grid-cols-2')
              }
            >
              <div className="min-w-0 space-y-2">
                {request ? (
                  <>
                    {group.revisions.size > 1 && (
                      <p className="text-sm font-medium text-primary">
                        {m.research_trace_shared({ count: group.revisions.size })}
                      </p>
                    )}
                    <h4 className="font-semibold">
                      <bdi>{labels[0] || m.knowledge_reference_exact()}</bdi>
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      {here && <>{referenceCopy(here.origin.locale).roles[here.role]} · </>}
                      <bdi dir="ltr" className="font-mono text-xs">
                        {shortenIdentifier(request.revisionId!, peers)}
                      </bdi>
                      {' · '}
                      <bdi>{request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
                    </p>
                    {!here && action}
                  </>
                ) : (
                  <p className="text-sm font-medium">
                    {here && <>{referenceCopy(here.origin.locale).roles[here.role]} · </>}
                    {m.knowledge_reference_unavailable()}
                  </p>
                )}
              </div>
              {here ? (
                <div className="self-center md:justify-self-end">{action}</div>
              ) : (
                <div className="min-w-0 space-y-2">
                  {origins.slice(0, 2)}
                  {origins.length > 2 && (
                    <KnowledgeDetails label={m.research_trace_more({ count: origins.length - 2 })}>
                      {origins.slice(2)}
                    </KnowledgeDetails>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <CataloguePageNavigation
          page={page}
          pages={pages}
          onPageChange={(page) => move({ page, query: position.query })}
          labels={{
            navigation: m.knowledge_reference_title(),
            previous: m.av_previous_page(),
            next: m.av_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      )}
    </section>
  );
}
