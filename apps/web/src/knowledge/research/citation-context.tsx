import { useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { PassagePreview } from '../passage-preview';
import { referenceCopy } from '../reference-copy';
import { samePassage, sharedSourceLimit, type KnowledgeReadRequest } from '../public-address';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { duplicate, sourceHref, type Source } from './evidence';
import { citationRoles, type CitationCheck, type CitationOrigin } from './citation-check';

export function SelectedConnections({
  sources,
  number,
  onJump,
}: {
  sources: Source[];
  number: number;
  onJump: (number: number) => void;
}) {
  const links = sources.flatMap((from, i) =>
    sources.flatMap((to, j) => {
      if (i === j || (i + 1 !== number && j + 1 !== number)) return [];
      return Array.from(citationRoles(from, to), (role) => {
        const peer = i + 1 === number ? j + 1 : i + 1;
        return (
          <button
            type="button"
            className={knowledgeActionLink + ' gap-1'}
            key={[i, j, role].join('-')}
            onClick={() => onJump(peer)}
          >
            [{i + 1}] {referenceCopy(from.request.locale).roles[role]} [{j + 1}]
            <span className="sr-only">{sources[peer - 1]!.document!.title}</span>
          </button>
        );
      });
    }),
  );
  return links.length ? <div className="flex flex-wrap gap-x-4 text-sm">{links}</div> : null;
}

export type CloseTrail = (request?: KnowledgeReadRequest, origin?: CitationOrigin) => void;

export function CitationContext({
  check,
  sources,
  request,
  close,
  retry,
}: {
  check: CitationCheck;
  sources: Source[];
  request: KnowledgeReadRequest;
  close: CloseTrail;
  retry: () => void;
}) {
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const { origins, incomplete, version } = check;
  const pages = Math.ceil(origins.length / 4);
  const peers = [request.revisionId!, ...origins.map((row) => row.request.revisionId!)];
  const added = duplicate(sources, request);
  const title = m.research_pair_from();
  return (
    <section className="min-w-0 space-y-3 text-sm">
      <h3 className="scroll-mt-24 text-base font-semibold" ref={heading} tabIndex={-1}>
        {title}
      </h3>
      {(incomplete || !origins.length) && <p role="alert">{m.research_pair_incomplete()}</p>}
      <ul className="divide-y divide-border">
        {origins.slice((page - 1) * 4, page * 4).map((origin, index) => {
          const { request: from, role, title, text } = origin;
          const selected = duplicate(sources, from);
          const fits = sources.length + (added ? 1 : 2) <= sharedSourceLimit;
          return (
            <li className="space-y-2 pb-3 not-first:pt-3" key={index}>
              <a
                href={sourceHref(from)}
                target="_blank"
                rel="noreferrer"
                className={knowledgeActionLink + ' gap-1 font-medium'}
              >
                <bdi>{title}</bdi>
                <ExternalLink aria-hidden className="size-4 shrink-0" />
              </a>
              <p className="text-muted-foreground">
                <bdi dir="ltr" className="font-mono text-xs">
                  {shortenIdentifier(from.revisionId!, peers)}
                </bdi>
                {' · '}
                <bdi>{from.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
              </p>
              {text ? (
                <PassagePreview text={text} />
              ) : (
                from.citation?.blockId && <p>{m.knowledge_backlinks_empty_preview()}</p>
              )}
              <p className="font-medium">
                {referenceCopy(from.locale).roles[role]} →{' '}
                <bdi dir="ltr" className="font-mono text-xs">
                  {shortenIdentifier(request.revisionId!, peers)}
                </bdi>{' '}
                · <bdi>{request.citation?.blockId ?? m.knowledge_reference_whole()}</bdi>
              </p>
              {selected ? (
                <p>{m.research_duplicate()}</p>
              ) : (
                !samePassage(from, request) &&
                (fits ? (
                  <Button className={knowledgeControl} onClick={() => close(request, origin)}>
                    {added ? m.research_pair_add_from() : m.research_pair_add()}
                    <span className="sr-only">
                      {' '}
                      · {title} · {from.citation?.blockId}
                    </span>
                  </Button>
                ) : (
                  <p>{added ? m.research_version_full() : m.research_pair_full()}</p>
                ))
              )}
            </li>
          );
        })}
      </ul>
      {pages > 1 && (
        <CataloguePageNavigation
          page={page}
          pages={pages}
          onPageChange={(next) => {
            setPage(next);
            heading.current?.focus({ preventScroll: true });
            heading.current?.scrollIntoView({ block: 'start' });
          }}
          labels={{
            navigation: title,
            previous: m.av_previous_page(),
            next: m.av_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      )}
      {(version.state === 'unknown' || incomplete || !origins.length) && (
        <Button className={knowledgeControl} variant="outline" onClick={retry}>
          {m.knowledge_retry()}
        </Button>
      )}
    </section>
  );
}
