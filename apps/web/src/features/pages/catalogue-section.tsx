import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { preparationDelay, SearchProgress } from '../../search/search-window/progress';
import { useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { publicLists } from './catalogue-read';
import { PageReadState, pageDeadline, preparingPage } from './page-read-state';
import { m } from '../../paraglide/messages.js';
import { searchPageHref } from '../../search/search-address';
import type { RoutePageData, RoutePageLoad } from './route';
import { isRecord, pageText } from './shared';

export type CatalogueContentProps = {
  page: RoutePageData;
  lists: RoutePageData['document']['content'][number]['props'][];
  locale: string;
  directory: boolean;
};

type CatalogueSectionProps = {
  Content: ComponentType<CatalogueContentProps>;
  result?: RoutePageLoad | undefined;
  locale: string;
  hostHref: string;
  directory?: boolean;
  showSearch?: boolean;
};

function waitingLists(result: RoutePageLoad | undefined, locale: string) {
  if (!result || result.kind === 'missing') return;
  const slots = new Set<string>();
  const keys = new Set<string>();
  const titles: string[] = [];
  if (result.kind !== 'page')
    return preparingPage(result) ? { slots, keys, titles, retryAt: pageDeadline(result) } : undefined;
  const { page } = result;
  if (!Object.values(page.reads).some((read) => read.status === 202 || read.status === 503)) return;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, { subject: page.subject ?? null });
  let retryAt = 0;
  for (const node of page.document.content) {
    if (node.type !== 'TypeList') continue;
    const key = plan.nodes[node.props.id];
    if (!key) continue;
    const read = page.reads[key];
    if (!read || read.status === 200) continue;
    const failure = {
      status: read.status,
      code: isRecord(read.body) && typeof read.body.code === 'string' ? read.body.code : undefined,
      retryAfter: read.headers?.['retry-after'],
    };
    if (!preparingPage(failure)) continue;
    slots.add(node.props.id);
    keys.add(key);
    const name = pageText(node.props.title, locale).text;
    if (name) titles.push(name);
    retryAt = Math.max(retryAt, pageDeadline(failure) ?? 0);
  }
  return keys.size ? { slots, keys, titles, retryAt } : undefined;
}

// One public read serves every waiting slot. Do not replace healthy siblings while someone reads them.
function fillCatalogue(result: RoutePageLoad, update: RoutePageLoad, keys: ReadonlySet<string>): RoutePageLoad {
  if (result.kind !== 'page' || update.kind === 'missing' || update.kind === 'rejected') return update;
  const { page } = result;
  const reads = { ...page.reads };
  const same =
    update.kind === 'page' &&
    page.profile === update.page.profile &&
    JSON.stringify(page.document) === JSON.stringify(update.page.document);
  for (const key of keys) {
    if (update.kind === 'page') {
      reads[key] = (same && update.page.reads[key]) || { status: 409, body: {} };
    } else {
      reads[key] = {
        status: update.status ?? 503,
        body: { code: update.code },
        ...(update.retryAfter ? { headers: { 'retry-after': update.retryAfter } } : {}),
      };
    }
  }
  return { kind: 'page', page: { ...page, reads } };
}

/** The public list definitions belong to Home, even when another page hosts them. */
export function CatalogueSection({
  Content,
  result: initial,
  locale,
  hostHref,
  directory = false,
  showSearch = !directory,
}: CatalogueSectionProps) {
  const o = { locale: locale as never };
  const source = useMemo(() => ({ initial, locale }), [initial, locale]);
  const [latest, setLatest] = useState<{ source: typeof source; result: RoutePageLoad }>();
  const result = latest?.source === source ? latest.result : initial;
  const waiting = useMemo(() => waitingLists(result, locale), [result, locale]);
  const request = useRef<AbortController | null>(null);
  const cancel = () => {
    request.current?.abort();
    request.current = null;
  };
  useLayoutEffect(() => cancel, [source]);
  async function check() {
    if (!waiting || !result || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const page = await publicLists({ data: locale, signal: controller.signal }).catch((): RoutePageLoad => ({
      kind: 'unavailable',
      code: 'dependency_unavailable',
    }));
    if (request.current !== controller) return;
    request.current = null;
    setLatest({ source, result: fillCatalogue(result, page, waiting.keys) });
  }
  const page = result?.kind === 'page' ? result.page : undefined;
  // These are the route's top-level catalogue slots, never a local search or imported seed manifest.
  const lists =
    page?.document.content.flatMap((node) =>
      isRecord(node) && node.type === 'TypeList' && isRecord(node.props) && !waiting?.slots.has(node.props.id)
        ? [node.props]
        : [],
    ) ?? [];
  const router = useRouter({ warn: false });
  const region = useRef<HTMLElement>(null);
  const actions = 'a[data-slot="see-all"][href], a[data-slot="next-page"][href], a[data-slot="retry"][href]';
  useLayoutEffect(() => {
    const root = region.current;
    if (!router || !root || !page) return;
    restoreHistoryReturnFocus(router, 'catalogue-directory', root, undefined, (href) =>
      Array.from(root.querySelectorAll<HTMLAnchorElement>(actions)).find((link) => link.getAttribute('href') === href),
    );
  }, [router, page]);
  const failure =
    result?.kind === 'rejected' || result?.kind === 'unavailable' || result?.kind === 'preparing' ? result : undefined;
  return (
    <section
      ref={region}
      onClick={(event) => {
        const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>(actions);
        const href = link && link.getAttribute('href');
        if (
          !router ||
          !link ||
          !href ||
          !href.startsWith(`/${locale}/search/list?`) ||
          !rememberHistoryReturnFocus(router, 'catalogue-directory', event, undefined, { link, key: href })
        )
          return;
        event.preventDefault();
        void router.navigate({ href });
      }}
      aria-labelledby="home-catalogue"
      className={directory ? '@container/directory min-w-0' : 'min-w-0 space-y-5 border-t border-border pt-6'}
    >
      <h2 id="home-catalogue" className={directory ? 'sr-only' : 'text-xl font-semibold sm:text-2xl'}>
        {m.home_catalogue({}, o)}
      </h2>
      {waiting && (
        <div data-home-catalogue-state="preparing" className="space-y-2">
          <p role="status" className="text-sm text-muted-foreground">
            {m.public_read_preparing({}, o)}
            {waiting.titles.length ? ' · ' + new Intl.ListFormat(locale).format(waiting.titles) : null}
          </p>
          <SearchProgress
            key={JSON.stringify([locale, hostHref])}
            receipt={waiting}
            limit={8}
            retryAt={waiting.retryAt}
            delay={preparationDelay}
            locale={locale}
            read={() => void check()}
            onStop={cancel}
          />
        </div>
      )}
      {page && lists.length ? (
        <Content page={page} lists={lists} locale={locale} directory={directory} />
      ) : waiting ? null : (
        <div
          role={failure?.kind === 'preparing' ? 'status' : failure ? 'alert' : 'status'}
          data-home-catalogue-state={result?.kind ?? 'missing'}
          data-response-status={failure?.status ?? ''}
          data-response-code={failure?.code ?? ''}
          className="space-y-2"
        >
          {failure ? (
            <PageReadState
              key={JSON.stringify(failure)}
              failure={failure}
              locale={locale}
              href={hostHref}
              label={m.home_catalogue_retry_host({}, o)}
            />
          ) : result?.kind === 'missing' ? (
            <p>{m.not_found_heading({}, o)}</p>
          ) : null}
        </div>
      )}
      {showSearch && (
        <a
          href={searchPageHref(locale)}
          className="inline-flex ui-touch-target min-h-9 max-w-full items-center whitespace-normal text-primary underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring"
        >
          {m.search_heading({}, o)}
        </a>
      )}
    </section>
  );
}
