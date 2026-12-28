import { useLayoutEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { PassagePreview } from '../passage-preview';
import { sameKnowledgeRequest } from '../public-read';
import { referenceCopy } from '../reference-copy';
import { samePassage, sharedSourceLimit, type KnowledgeReadRequest } from '../public-address';
import { knowledgeActionLink, knowledgeControl } from '../workspace';
import { checkSource, duplicate, researchHref, sourceHref, type Source } from './evidence';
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

type Pair = { origin: CitationOrigin; href?: string | null };
export type PairFailure = 'interrupted' | 'changed';

export function CitationContext({
  check,
  sources,
  request,
  close,
  retry,
  onFailure,
}: {
  check: CitationCheck;
  sources: Source[];
  request: KnowledgeReadRequest;
  close: CloseTrail;
  retry: () => void;
  onFailure: (failure: PairFailure) => void;
}) {
  const [page, setPage] = useState(1);
  const [pair, setPair] = useState<Pair>();
  const attempt = useRef(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { origins, incomplete, version } = check;
  const pages = Math.ceil(origins.length / 4);
  const peers = [request.revisionId!, ...origins.map((row) => row.request.revisionId!)];
  const added = duplicate(sources, request);
  const title = m.research_pair_from();
  useLayoutEffect(
    () => () => {
      attempt.current++;
    },
    [],
  );
  useLayoutEffect(() => {
    link.current?.focus();
  }, [pair]);

  // Re-read this exact attachment, even if the reader entered its publication
  // at a different block. A live version lookup cannot establish this edge.
  async function prepare(origin: CitationOrigin) {
    const id = ++attempt.current;
    setPair({ origin });
    const [from, to] = await Promise.all([
      checkSource({ request: origin.request, comment: '' }),
      checkSource({ request, comment: '' }),
    ]);
    if (id !== attempt.current) return;
    if (from.failure === 'interrupted' || to.failure === 'interrupted') {
      onFailure('interrupted');
      return;
    }
    if (
      !sameKnowledgeRequest(from.request, origin.request) ||
      !sameKnowledgeRequest(to.request, request) ||
      !citationRoles(from, to).has(origin.role)
    ) {
      onFailure('changed');
      return;
    }
    setPair({ origin, href: researchHref(request.locale, [from.request, to.request]) });
  }

  // Let the native new-tab action finish before retiring the link. The next
  // opening requires another check, even if the reader never left this page.
  function opened() {
    const id = attempt.current;
    window.setTimeout(() => {
      if (attempt.current !== id) return;
      trigger.current?.focus({ preventScroll: true });
      setPair(undefined);
    }, 0);
  }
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
          const separate =
            !samePassage(from, request) &&
            (sources.length === sharedSourceLimit || (!selected && !added && sources.length + 2 > sharedSourceLimit));
          const active = pair?.origin === origin ? pair : undefined;
          const checking = active && active.href === undefined;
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
              {separate ? (
                <div className="space-y-2">
                  {(origins.length === 1 || active) && (
                    <p className="text-muted-foreground">{m.research_pair_scope()}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Button
                      ref={active ? trigger : undefined}
                      type="button"
                      variant="outline"
                      className={knowledgeControl}
                      aria-disabled={checking}
                      onClick={() => {
                        if (!checking) void prepare(origin);
                      }}
                    >
                      {checking ? m.knowledge_reference_loading() : m.research_pair_prepare()}
                      <span className="sr-only">
                        {' '}
                        · {title} · {from.citation?.blockId}
                      </span>
                    </Button>
                    {active &&
                      (active.href ? (
                        <a
                          ref={link}
                          className={knowledgeActionLink + ' gap-1 font-medium'}
                          href={active.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={opened}
                          onAuxClick={(event) => {
                            if (event.button === 1) opened();
                          }}
                        >
                          {m.research_pair_open()} <ExternalLink aria-hidden className="size-4 shrink-0" />
                        </a>
                      ) : (
                        active.href === null && <p role="alert">{m.research_too_long()}</p>
                      ))}
                  </div>
                </div>
              ) : selected ? (
                <p>{m.research_duplicate()}</p>
              ) : (
                !samePassage(from, request) && (
                  <Button className={knowledgeControl} onClick={() => close(request, origin)}>
                    {added ? m.research_pair_add_from() : m.research_pair_add()}
                    <span className="sr-only">
                      {' '}
                      · {title} · {from.citation?.blockId}
                    </span>
                  </Button>
                )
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
            attempt.current++;
            setPair(undefined);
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
