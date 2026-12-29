import type { ComponentProps, ReactNode } from 'react';
import { dataComponents, PageData } from './data';
import type { PageMessages } from './page-context';
import { homeJsonLd, serializeJsonLd } from './jsonld';
import { layoutComponents, PageHost, PageRoot, pageDefinitions } from './layout';
import { CompositionRender } from './render';
import { isRecord } from './shared';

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

function routePageJsonLd(page: RoutePageData, locale: string, origin = 'https://rezics.com'): string | undefined {
  return page.route === '/' ? serializeJsonLd(homeJsonLd({ origin, locale })) : undefined;
}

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
  cacheReader,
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
  cacheReader?: string | undefined;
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
          cacheReader={cacheReader}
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
