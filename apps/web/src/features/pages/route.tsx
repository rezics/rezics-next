import { Link } from '@tanstack/react-router';
import { useContext, type ComponentProps, type ReactNode } from 'react';
import { dataComponents, PageData } from './data';
import type { PageMessages } from './page-context';
import { homeJsonLd, serializeJsonLd } from './jsonld';
import { layoutComponents, PageHost, PageRoot, pageDefinitions } from './layout';
import { CompositionRender } from './render';
import { isRecord, PlainLink, type LinkProps } from './shared';
import { ZoneDestinationsContext, ZoneTypeList, type ZoneDestinations } from './type-list';

type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
type RouteDocument = {
  root: { props: { [key: string]: JsonValue } };
  content: { type: string; props: { id: string; [key: string]: JsonValue } }[];
};

export type RoutePageData = {
  route: string;
  subject?: string;
  profile: string;
  template: { scope: 'base' | 'generic' | 'route' | 'type'; key: string | null };
  document: RouteDocument;
  reads: Record<string, { status: number; body: JsonValue; headers?: Record<string, string> }>;
};

export type RoutePageLoad =
  | { kind: 'missing' }
  | { kind: 'page'; page: RoutePageData }
  | { kind: 'preparing'; status: number; code: string; retryAfter?: string }
  | { kind: 'rejected'; status: number; code: string; retryAfter?: string }
  | { kind: 'unavailable'; status?: number; code: string; retryAfter?: string };

export function routePageJsonLd(
  page: RoutePageData,
  locale: string,
  origin = 'https://rezics.com',
): string | undefined {
  return page.route === '/' ? serializeJsonLd(homeJsonLd({ origin, locale })) : undefined;
}

export { loadRoutePage } from './route-page-load';

const slotsByType = new Map(pageDefinitions.map(({ type, slots }) => [type, slots]));

/** Whether the template already carries its page heading: a level-1 `Heading` or a `SubjectHeader`. */
function hasPageHeading(nodes: unknown): boolean {
  if (!Array.isArray(nodes)) return false;
  return nodes.some((node) => {
    if (!isRecord(node) || typeof node.type !== 'string' || !isRecord(node.props)) return false;
    if (node.type === 'SubjectHeader' || (node.type === 'Heading' && node.props.level === 1)) return true;
    return (slotsByType.get(node.type) ?? []).some((slot) =>
      hasPageHeading((node.props as Record<string, unknown>)[slot]),
    );
  });
}

/** Render a route document through the shared composition and page-read context. */
export function RoutePage({
  page,
  locale,
  heading,
  messages,
  link,
  personal,
  nonce,
  renderJsonLd = true,
  currentHref,
  listHref,
  memberHref,
  components,
  root = PageRoot,
}: {
  page: RoutePageData;
  locale: string;
  heading: string;
  messages: PageMessages;
  link?: ComponentProps<typeof PageData>['link'];
  personal?: ReactNode;
  nonce?: string;
  renderJsonLd?: boolean;
  currentHref?: string;
  listHref?: (node: string, cursor?: string) => string | undefined;
  components?: ComponentProps<typeof CompositionRender>['components'];
  root?: ComponentProps<typeof CompositionRender>['root'];
  memberHref?: (subject: { id: string; label: string }) => string;
}) {
  const jsonLd = routePageJsonLd(page, locale);
  return (
    <>
      <PageHost personal={personal}>
        {!hasPageHeading(page.document.content) && <h1 className="sr-only">{heading}</h1>}
        <PageData
          appendCoverSources
          locale={locale}
          listTarget={page.route.startsWith('/') ? { route: page.route } : undefined}
          pageTarget={page.route.startsWith('/') ? { route: page.route } : undefined}
          subject={page.subject ?? null}
          pageLabel={heading}
          document={page.document}
          reads={page.reads}
          messages={messages}
          {...(link ? { link } : {})}
          {...(currentHref !== undefined ? { currentHref } : {})}
          {...(listHref !== undefined ? { listHref } : {})}
          {...(memberHref !== undefined ? { memberHref } : {})}
        >
          <CompositionRender
            document={page.document}
            definitions={pageDefinitions}
            components={{ ...layoutComponents, ...dataComponents, ...components }}
            root={root}
          />
        </PageData>
      </PageHost>
      {renderJsonLd && jsonLd !== undefined && (
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLd }} />
      )}
    </>
  );
}

const zoneSubject = /^\/([^/]+)\/zones\/([^/]+)\/subjects\/([^/?#]+)(?:\/([^/?#]+))?$/;

function zoneSubjectHref(locale: string, zoneId: string, subjectId: string, view?: string): string {
  const base = `/${encodeURIComponent(locale)}/zones/${encodeURIComponent(zoneId)}/subjects/${encodeURIComponent(subjectId)}`;
  return view && view !== 'overview' ? `${base}/${encodeURIComponent(view)}` : base;
}

export function ZoneSubjectLink({ href, ...props }: LinkProps) {
  const destinations = useContext(ZoneDestinationsContext);
  const match = zoneSubject.exec(href);
  if (match) {
    try {
      const locale = decodeURIComponent(match[1]!);
      const zoneId = decodeURIComponent(match[2]!);
      const subjectId = decodeURIComponent(match[3]!);
      const view = match[4] ? decodeURIComponent(match[4]) : undefined;
      const target = zoneSubjectHref(locale, zoneId, subjectId, view);
      return <Link to={target} {...props} />;
    } catch {
      /* Fall through to a plain localized address. */
    }
  }
  if (destinations && href.startsWith(`/${destinations.locale}/zones/${destinations.zoneId}`))
    return <a href={href} {...props} />;
  return <PlainLink href={href} {...props} />;
}

/** Configured Zone pages keep TypeList continuation and subject cards on the Zone route. */
export function ZoneRoutePage({
  page,
  locale,
  heading,
  messages,
  destinations,
}: {
  page: RoutePageData;
  locale: string;
  heading: string;
  messages: PageMessages;
  destinations: ZoneDestinations;
  nonce?: string;
}) {
  return (
    <ZoneDestinationsContext.Provider value={destinations}>
      <PageHost>
        {!hasPageHeading(page.document.content) && <h1 className="sr-only">{heading}</h1>}
        <PageData
          appendCoverSources
          locale={locale}
          subject={page.subject ?? null}
          pageLabel={heading}
          document={page.document}
          reads={page.reads}
          messages={messages}
          link={ZoneSubjectLink}
        >
          <CompositionRender
            document={page.document}
            definitions={pageDefinitions}
            components={{ ...layoutComponents, ...dataComponents, TypeList: ZoneTypeList }}
            root={PageRoot}
          />
        </PageData>
      </PageHost>
    </ZoneDestinationsContext.Provider>
  );
}

export function zonePageDestinations(
  zoneId: string,
  locale: string,
  route: string,
  search: { cursor?: string; list?: string } = {},
): ZoneDestinations {
  return {
    zoneId,
    locale,
    route,
    ...(search.list ? { list: search.list } : {}),
    ...(search.cursor ? { cursor: search.cursor } : {}),
  };
}
