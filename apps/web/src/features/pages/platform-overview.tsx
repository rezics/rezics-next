import { useContext, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useRouter } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import type { Release } from '@rezics/definitions/contract';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { discoverySearchHref } from '../../search/search-params';
import { useSession } from '../../session/query';
import { rememberHistoryReturnFocus, restoreHistoryReturnFocus } from '../../shell/history-return-focus';
import { CandidateValue } from './scalar-value';
import { fieldLabel, pageText, type PageLink, type Related, type Subject } from './shared';
import { publicPublicationStatements } from './subject-metadata';
import { typeExtends } from '@rezics/definitions/contract';

const operator = 'rezics:operatedBy';
const listing = 'rezics:distributedOn';
const client = 'rezics:clientOf';
const copyLink =
  'ui-touch-target inline-flex items-center rounded-sm text-sm font-medium underline underline-offset-4 hover:text-destination focus-visible:outline-2 focus-visible:outline-ring';

function PlatformLinks({ children, owner, className }: { children: ReactNode; owner?: string; className: string }) {
  const router = useRouter({ warn: false });
  const root = useRef<HTMLDivElement>(null);
  const scope = owner ? 'platform-copies' : 'platform-overview';
  useLayoutEffect(() => {
    const group = root.current;
    if (router && group)
      restoreHistoryReturnFocus(router, scope, group, owner, (href) =>
        Array.from(group.querySelectorAll<HTMLAnchorElement>('a[href]')).find(
          (link) => link.getAttribute('href') === href,
        ),
      );
  }, [router, scope, owner]);
  return (
    <div
      ref={root}
      className={className}
      onClickCapture={(event) => {
        const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
        const href = link && link.getAttribute('href');
        if (!router || !link || !href || !rememberHistoryReturnFocus(router, scope, event, owner, { link, key: href }))
          return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </div>
  );
}

function MyCopies({ platformId, locale }: { platformId: string; locale: string }) {
  const session = useSession();
  if (session.state !== 'signed-in' || !session.subject) return null;
  const options = { locale: locale as never };
  const href = `/${encodeURIComponent(locale)}/library/copies?${new URLSearchParams({ platformId })}`;
  return (
    <Exposure operation="copy.list">
      <PlatformLinks owner={session.subject} className="flex min-w-0 items-baseline gap-x-4 text-sm">
        <span className="shrink-0 text-muted-foreground">{m.library_heading({}, options)}</span>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4">
          <a className={copyLink} href={href}>
            {m.subject_platform_copies({}, options)}
          </a>
          <a className={copyLink} href={`${href}&status=owned`}>
            {m.subject_platform_owned({}, options)}
          </a>
        </div>
      </PlatformLinks>
    </Exposure>
  );
}

/** Search owns the inverse result windows. The platform itself carries no inventory or listing counts. */
export function PlatformOverview({
  subject,
  related,
  definitions,
  locale,
  link,
}: {
  subject: Subject;
  related: Related;
  definitions: Pick<Release, 'types' | 'properties'> | undefined;
  locale: string;
  link: PageLink;
}) {
  const queryClient = useContext(QueryClientContext);
  const type = definitions?.types[subject.type];
  if (!definitions || !type) return null;
  const options = { locale: locale as never };
  const destinations = [
    { property: listing, label: m.subject_platform_listings({}, options) },
    { property: client, label: m.subject_platform_clients({}, options) },
  ].filter(({ property }) => {
    const slot = definitions.properties[property];
    return slot?.datatype === 'wikibase-item' && slot.relation && slot.targets?.includes(subject.type);
  });
  const slot = definitions.properties[operator];
  const label = fieldLabel(pageText(slot?.labels, locale), locale);
  const operators =
    label.text && type.properties.includes(operator) && slot?.datatype === 'wikibase-item'
      ? publicPublicationStatements(subject, operator).filter(({ property, value }) => {
          const id = value.content;
          const entry = typeof id === 'string' && Object.hasOwn(related, id) ? related[id] : undefined;
          const targetType = entry?.type;
          return (
            property.id === operator &&
            property.data_type === 'wikibase-item' &&
            value.type === 'value' &&
            targetType &&
            slot.targets?.some((target) => typeExtends(definitions, targetType, target)) &&
            pageText(entry?.labels, locale).text
          );
        })
      : [];
  if (!destinations.length && !operators.length) return null;

  return (
    <section
      data-slot="platform-overview"
      aria-label={m.subject_platform_title({}, options)}
      className="min-w-0 space-y-3"
    >
      <PlatformLinks className="space-y-4">
        {operators.length > 0 && (
          <dl className="flex min-w-0 flex-wrap gap-x-2 gap-y-1 text-sm wrap-anywhere [&_a]:font-medium [&_a]:text-destination [&_a]:underline [&_a]:underline-offset-4">
            <dt className="text-muted-foreground" lang={label.lang}>
              {label.text}
            </dt>
            {operators.map((statement) => (
              <dd key={statement.id}>
                <CandidateValue snak={statement} related={related} locale={locale} link={link} />
              </dd>
            ))}
          </dl>
        )}
        {destinations.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-2">
            {destinations.map(({ property, label }) => (
              <a
                key={property}
                className={buttonVariants({
                  variant: property === listing ? 'default' : 'outline',
                  className: 'ui-control max-w-full whitespace-normal wrap-anywhere',
                })}
                href={discoverySearchHref(locale, {
                  query: '',
                  type: undefined,
                  sort: undefined,
                  cursor: undefined,
                  facets: { [property]: [subject.id] },
                })}
              >
                {label}
              </a>
            ))}
          </div>
        )}
      </PlatformLinks>
      {queryClient && <MyCopies platformId={subject.id} locale={locale} />}
    </section>
  );
}
