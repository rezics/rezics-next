import { useLayoutEffect, useRef } from 'react';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { PageReadState } from './page-read-state';
import { m } from '../../paraglide/messages.js';
import { searchPageHref } from '../../search/search-address';
import { PageData } from './data';
import type { RoutePageLoad } from './route';
import { isRecord } from './shared';
import { TypeList } from './type-list';
import { SubjectLink, subjectPageMessages } from './route-support';

/** Keep the native Home plan and Search-owned TypeList admission, pagination and canonical destinations. */
export function HomeCatalogue({ result, locale }: { result?: RoutePageLoad | undefined; locale: string }) {
  return <CatalogueLists result={result} locale={locale} hostHref={`/${locale}`} />;
}

/** The public list definitions belong to Home, even when another page hosts them. */
export function CatalogueLists({
  result,
  locale,
  hostHref,
  directory = false,
}: {
  result?: RoutePageLoad | undefined;
  locale: string;
  hostHref: string;
  directory?: boolean;
}) {
  const o = { locale: locale as never };
  const page = result?.kind === 'page' ? result.page : undefined;
  // These are the route's top-level catalogue slots, never a local search or imported seed manifest.
  const lists =
    page?.document.content.flatMap((node) =>
      isRecord(node) && node.type === 'TypeList' && isRecord(node.props) ? [node.props] : [],
    ) ?? [];
  const router = useRouter({ warn: false });
  const region = useRef<HTMLElement>(null);
  const actions = 'a[data-slot="see-all"][href], a[data-slot="next-page"][href]';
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
      {page && lists.length ? (
        <PageData
          locale={locale}
          subject={page.subject ?? null}
          document={page.document}
          reads={page.reads}
          messages={subjectPageMessages(locale)}
          link={SubjectLink}
          listTarget={{ route: '/' }}
          pageTarget={{ route: '/' }}
        >
          {lists.map((props) => (
            <TypeList key={props.id as string} {...props} directory={directory} />
          ))}
        </PageData>
      ) : (
        <div
          role={failure?.kind === 'preparing' ? 'status' : failure ? 'alert' : 'status'}
          data-home-catalogue-state={result?.kind ?? 'missing'}
          data-response-status={failure?.status ?? ''}
          data-response-code={failure?.code ?? ''}
          className="space-y-2"
        >
          {failure ? (
            <PageReadState key={JSON.stringify(failure)} failure={failure} locale={locale} href={hostHref} />
          ) : result?.kind === 'missing' ? (
            <p>{m.not_found_heading({}, o)}</p>
          ) : null}
        </div>
      )}
      {!directory && (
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
