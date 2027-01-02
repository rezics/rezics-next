import { browserSessionOwner } from '../reader/lifetime';
import { useAdmittedWindow } from '../search/use-admitted-page-trail';
import { VisitedPageNavigation, type PageActivation } from '../search/visited-page-navigation';
import type { PageTrail, PageMove } from '../search/visited-pages';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { useLocation, useRouter, useRouterState } from '@tanstack/react-router';
import { EditionTechnicalDetails } from './edition-identity';
import { editionRevisionDate, editionSubjectName } from './edition-format';
import { ContentItem } from '@rezics/ui/content-item';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRowControl } from '@rezics/ui/list-row';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import type { CreatorEditionsPage } from './creator-editions';
import { useSession } from '../session/query';
import {
  addCreatorEditionOriginToken,
  createCreatorEditionOrigin,
  creatorEditionOriginTokenFromSearch,
  readCreatorEditionOrigin,
  restartCreatorEditionOrigin,
  retireCreatorEditionOrigin,
  type CreatorEditionOriginResolution,
} from './creator-edition-origin';
import { CreatorEditionOriginPanel } from './creator-edition-origin-panel';

export function creatorEditionsHref(cursor?: string): string {
  return localizeHref(`/editions${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
}

const inventoryBoundaryId = 'creator-editions-inventory';
const inventoryLink = (variant: 'default' | 'outline' | 'ghost' = 'default') =>
  buttonVariants({ variant, className: 'ui-control text-center' });

/** Native document navigation hands focus to an admitted page, including without hydration. */
export function creatorEditionsContinuationHref(cursor?: string): string {
  return `${creatorEditionsHref(cursor)}#${inventoryBoundaryId}`;
}

type CreatorEditionsViewProps = { page: CreatorEditionsPage; cursor?: string | undefined };

export function CreatorEditionsOriginView({ page, cursor }: CreatorEditionsViewProps) {
  const router = useRouter();
  const locationSearch = useLocation({ select: (location) => location.search });
  const originToken = creatorEditionOriginTokenFromSearch(locationSearch);
  const session = useSession();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const moving = useRouterState({ select: (state) => state.status === 'pending' });
  const { trail, pending, cycle } = useAdmittedWindow(
    JSON.stringify([owner.revision, session.subject, getLocale()]),
    cursor,
    page.kind === 'ready' ? page.next : null,
    page.kind === 'loading' || page.kind === 'unavailable'
      ? 'pending'
      : page.kind === 'ready' && session.subject
        ? 'ready'
        : 'reset',
    'creator-editions',
    !originToken && page.kind === 'ready' && !page.editions.length
      ? (target) => {
          if (moving || owner !== browserSessionOwner.getSnapshot()) return;
          void router.navigate({ href: creatorEditionsContinuationHref(target), replace: true });
        }
      : undefined,
  );
  const [origin, setOrigin] = useState<CreatorEditionOriginResolution | null>(null);
  const [returnedEdition, setReturnedEdition] = useState<'checking' | 'present' | 'missing' | undefined>();
  const preserveOriginOnLeave = useRef(false);
  const priorCredential = useRef<string | null>(null);
  const sawCredential = useRef(false);
  useEffect(
    () => () => {
      if (!preserveOriginOnLeave.current) retireCreatorEditionOrigin(originToken);
    },
    [originToken],
  );
  useEffect(() => {
    if (!originToken) {
      setOrigin(null);
      setReturnedEdition(undefined);
      return;
    }
    if (session.state === 'unknown') return;
    const resolution = readCreatorEditionOrigin(originToken, session.subject);
    if (resolution.kind === 'current' && resolution.receipt.cursor !== (cursor ?? null)) {
      retireCreatorEditionOrigin(originToken);
      setOrigin({ kind: 'lost', reason: 'replaced' });
      setReturnedEdition(undefined);
      return;
    }
    setOrigin(resolution);
    setReturnedEdition(resolution.kind === 'current' && page.kind === 'loading' ? 'checking' : undefined);
  }, [cursor, originToken, page.kind, session.state, session.subject]);

  useEffect(() => {
    if (!sawCredential.current) {
      if (session.csrfToken) {
        priorCredential.current = session.csrfToken;
        sawCredential.current = true;
      }
      return;
    }
    if (priorCredential.current !== session.csrfToken) {
      priorCredential.current = session.csrfToken;
      retireCreatorEditionOrigin(originToken);
      if (originToken) setOrigin({ kind: 'lost', reason: 'account' });
      setReturnedEdition(undefined);
    }
  }, [originToken, session.csrfToken]);

  useEffect(() => {
    if (origin?.kind !== 'current') {
      setReturnedEdition(undefined);
      return;
    }
    if (page.kind === 'loading') {
      setReturnedEdition('checking');
      return;
    }
    if (page.kind !== 'ready' || !origin.receipt.editionId) {
      setReturnedEdition(undefined);
      return;
    }
    const edition = page.editions.find((item) => item.editionId === origin.receipt.editionId);
    if (!edition) {
      setReturnedEdition('missing');
      return;
    }
    setReturnedEdition('present');
    const row = document.getElementById(`creator-edition-${origin.receipt.editionId}`);
    row?.focus();
  }, [origin, page]);

  function navigateFromInventory(event: MouseEvent<HTMLElement>) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a');
    if (
      !anchor ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (anchor.target && anchor.target !== '_self') return;
    // Page links and the gap editor use the same activation after the capture phase.
    if (anchor.closest('[data-slot="pagination"]')) return;
    const destination = new URL(anchor.href, window.location.href);
    if (destination.origin !== window.location.origin) return;
    const path = destination.pathname;
    const isAuthoring = path.endsWith('/editions/new') || path.endsWith('/creator/offers/new');
    if (isAuthoring && session.subject && page.kind === 'ready') {
      const editionId = destination.searchParams.get('editionId');
      const token = createCreatorEditionOrigin({ accountId: session.subject, cursor: cursor ?? null, editionId });
      if (!token) return;
      preserveOriginOnLeave.current = true;
      event.preventDefault();
      const canonical = anchor.getAttribute('href') ?? destination.pathname + destination.search;
      void router.navigate({ href: addCreatorEditionOriginToken(canonical, token) });
      return;
    }
    if (originToken && origin?.kind === 'current') {
      const current = readCreatorEditionOrigin(originToken, session.subject);
      if (current.kind !== 'current' || current.receipt.cursor !== (cursor ?? null)) {
        retireCreatorEditionOrigin(originToken);
        setOrigin({ kind: 'lost', reason: current.kind === 'current' ? 'replaced' : current.reason });
        return;
      }
      const sameAddress = path.endsWith('/editions') && destination.searchParams.get('cursor') === (cursor ?? null);
      if (anchor.hasAttribute('data-creator-origin-restart')) {
        const receipt = restartCreatorEditionOrigin(current.receipt.token);
        if (receipt) {
          preserveOriginOnLeave.current = true;
          event.preventDefault();
          void router.navigate({
            href: addCreatorEditionOriginToken(anchor.getAttribute('href') ?? creatorEditionsHref(), originToken),
          });
          return;
        }
      }
      if (sameAddress) {
        preserveOriginOnLeave.current = true;
        event.preventDefault();
        void router.navigate({
          href: addCreatorEditionOriginToken(anchor.getAttribute('href') ?? creatorEditionsHref(cursor), originToken),
        });
        return;
      }
      // A new page or a changed cursor is a new inventory occurrence. Do not carry
      // the old focus target forward as if it had been admitted there.
      retireCreatorEditionOrigin(originToken);
    }
  }

  function restartInventory() {
    const href = creatorEditionsContinuationHref();
    if (!originToken || origin?.kind !== 'current') return router.navigate({ href });
    const current = readCreatorEditionOrigin(originToken, session.subject);
    const receipt =
      current.kind === 'current' && current.receipt.cursor === (cursor ?? null)
        ? restartCreatorEditionOrigin(originToken)
        : null;
    if (!receipt) return router.navigate({ href });
    preserveOriginOnLeave.current = true;
    return router.navigate({ href: addCreatorEditionOriginToken(href, originToken) });
  }

  function moveInventory({ href, trigger }: PageActivation, _cursor: string | undefined, movement: PageMove) {
    if (movement !== 'first') retireCreatorEditionOrigin(originToken);
    const navigation = movement === 'first' ? restartInventory() : router.navigate({ href });
    void navigation.then(() => {
      if (document.activeElement === trigger || document.activeElement === document.body)
        document.getElementById(inventoryBoundaryId)?.focus({ preventScroll: true });
    });
  }

  return (
    <div onClickCapture={navigateFromInventory}>
      {origin?.kind === 'current' && returnedEdition === 'present' ? (
        <p role="status" className="sr-only">
          {m.creator_edition_origin_present()}
        </p>
      ) : origin && !(origin.kind === 'current' && !origin.receipt.cursor && !origin.receipt.editionId) ? (
        <CreatorEditionOriginPanel
          resolution={origin}
          {...(returnedEdition ? { occurrence: returnedEdition } : {})}
          onRestart={restartInventory}
          {...(origin.kind === 'current' ? { editionId: origin.receipt.editionId } : {})}
        />
      ) : null}
      <CreatorEditionsView
        page={pending ? { kind: 'loading' } : cycle ? { kind: 'stale' } : page}
        cursor={cursor}
        trail={trail}
        busy={moving}
        onMove={moveInventory}
      />
    </div>
  );
}

export function CreatorEditionsView({
  page,
  cursor,
  trail,
  busy,
  onMove,
}: CreatorEditionsViewProps & {
  trail?: PageTrail;
  busy?: boolean;
  onMove?: (activation: PageActivation, cursor: string | undefined, movement: PageMove) => void;
}) {
  const peers = identityPeers(
    page.kind === 'ready' ? page.editions : [],
    (edition) => edition.editionId,
    (edition) => [
      editionSubjectName(edition.identity?.subject),
      edition.state,
      edition.identity?.revisionCreatedAt ? editionRevisionDate(edition.identity.revisionCreatedAt) : null,
      edition.licence,
    ],
  );
  const href = creatorEditionsHref(cursor);
  const guest = page.kind === 'sign-in';
  const start = localizeHref('/editions/new');
  const first = guest || (page.kind === 'ready' && !cursor && !page.next && !page.editions.length);
  const notice =
    page.kind === 'denied'
      ? m.creator_editions_denied()
      : page.kind === 'loading'
        ? m.creator_editions_loading()
        : page.kind === 'stale'
          ? m.creator_editions_stale()
          : m.creator_editions_unavailable();
  return (
    <section
      id={page.kind === 'ready' ? inventoryBoundaryId : undefined}
      tabIndex={page.kind === 'ready' ? -1 : undefined}
      className="w-full min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] space-y-5 text-foreground wrap-anywhere"
      aria-labelledby="creator-editions-heading"
      aria-describedby={page.kind === 'ready' && page.editions.length === 0 ? 'creator-editions-empty' : undefined}
    >
      <header
        className={
          first
            ? 'mx-auto max-w-2xl space-y-5 py-5 sm:py-12'
            : 'flex flex-wrap items-center justify-between gap-3 border-b pb-5'
        }
      >
        <PageHeading id="creator-editions-heading">{m.creator_editions_heading()}</PageHeading>
        {first && (
          <p id="creator-editions-empty" className="max-w-prose leading-relaxed text-muted-foreground">
            {m.creator_editions_empty()}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <a className={inventoryLink()} href={guest ? websiteSignInHref(start) : start}>
            {m.creator_editions_create()}
          </a>
          {guest && (
            <a className={inventoryLink('outline')} href={websiteSignInHref(href)}>
              {m.creator_editions_open()}
            </a>
          )}
        </div>
      </header>
      {first ? null : page.kind === 'loading' ? (
        <div>
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
          <div aria-hidden="true" className="divide-y">
            {['w-2/3', 'w-1/2', 'w-3/4'].map((width) => (
              <div key={width} className="space-y-3 py-5">
                <Skeleton className={`h-5 ${width} motion-reduce:animate-none`} />
                <Skeleton className="h-4 w-1/3 motion-reduce:animate-none" />
              </div>
            ))}
          </div>
        </div>
      ) : page.kind !== 'ready' ? (
        <EmptyState
          title={notice}
          density="compact"
          tone="attention"
          role="alert"
          actions={
            <>
              <a
                className={inventoryLink('outline')}
                href={page.kind === 'stale' ? creatorEditionsContinuationHref() : href}
                data-creator-origin-restart={page.kind === 'stale' ? '' : undefined}
              >
                {page.kind === 'stale' ? m.creator_editions_restart() : m.creator_editions_retry()}
              </a>
              {page.kind === 'unavailable' && cursor && (
                <a
                  className={inventoryLink('ghost')}
                  href={creatorEditionsContinuationHref()}
                  data-creator-origin-restart=""
                >
                  {m.creator_editions_restart()}
                </a>
              )}
            </>
          }
        />
      ) : (
        <>
          {page.editions.length === 0 ? (
            <div id="creator-editions-empty">
              <EmptyState
                title={
                  page.next
                    ? m.creator_editions_sparse()
                    : cursor
                      ? m.creator_editions_page_empty()
                      : m.creator_editions_empty()
                }
                density="compact"
                role="status"
              />
            </div>
          ) : (
            <ul className="min-w-0 divide-y divide-border">
              {page.editions.map((edition) => (
                <ContentItem
                  key={edition.editionId}
                  id={`creator-edition-${edition.editionId}`}
                  tabIndex={-1}
                  className="scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] py-4 focus-visible:outline-2 focus-visible:outline-ring"
                  headingLevel={2}
                  title={editionSubjectName(edition.identity?.subject)}
                  {...(peers.has(edition.editionId)
                    ? {
                        primaryLinkLabel:
                          editionSubjectName(edition.identity?.subject) +
                          ' · ' +
                          shortenIdentifier(edition.editionId, peers.get(edition.editionId)),
                      }
                    : {})}
                  {...(edition.identity?.subject.label ? { titleLang: edition.identity.subject.label.language } : {})}
                  {...(edition.state === 'published'
                    ? { href: localizeHref(`/editions/${encodeURIComponent(edition.editionId)}`) }
                    : edition.state === 'draft'
                      ? { href: localizeHref(`/editions/new?editionId=${encodeURIComponent(edition.editionId)}`) }
                      : {})}
                  state={
                    edition.state === 'draft' ? null : (
                      <span className="text-sm font-medium text-muted-foreground">
                        {edition.state === 'published'
                          ? m.creator_editions_published()
                          : m.creator_editions_withdrawn()}
                      </span>
                    )
                  }
                  metadata={
                    <div className="flex w-full min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums">
                      {edition.state === 'draft' && (
                        <span className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4">
                          {m.creator_editions_resume()}
                        </span>
                      )}
                      {edition.identity?.revisionCreatedAt && (
                        <p>
                          {m.edition_identity_revision_date({
                            date: editionRevisionDate(edition.identity.revisionCreatedAt),
                          })}
                        </p>
                      )}
                      <dl>
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <dt className="text-xs text-muted-foreground">{m.creator_editions_licence()}</dt>
                          <dd className="break-words text-foreground [overflow-wrap:anywhere]">{edition.licence}</dd>
                        </div>
                      </dl>
                      {peers.has(edition.editionId) && (
                        <ResourceIdentifier
                          value={edition.editionId}
                          peers={peers.get(edition.editionId)}
                          label={m.creator_editions_reference()}
                        />
                      )}
                      <ListRowControl className="min-w-0">
                        <EditionTechnicalDetails edition={edition} />
                      </ListRowControl>
                    </div>
                  }
                  actions={
                    edition.state === 'published' ? (
                      <a
                        className={inventoryLink('outline')}
                        href={localizeHref(`/creator/offers/new?editionId=${encodeURIComponent(edition.editionId)}`)}
                      >
                        {m.creator_editions_offer()}
                      </a>
                    ) : null
                  }
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
            <a className={inventoryLink('ghost')} href={href} data-creator-origin-retry="">
              {m.creator_editions_refresh()}
            </a>
            <VisitedPageNavigation
              section={m.creator_editions_pagination()}
              current={cursor}
              offered={page.next}
              trail={trail}
              busy={busy}
              href={creatorEditionsContinuationHref}
              onMove={onMove}
            />
          </div>
        </>
      )}
    </section>
  );
}
