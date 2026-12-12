import { useContext } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { Release } from '@rezics/definitions/contract';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Exposure } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { discoverySearchHref } from '../../search/search-params';
import { useSession } from '../../session/query';
import { OverviewSection } from './overview-section';
import { CandidateValue } from './scalar-value';
import { fieldLabel, pageText, type PageLink, type Related, type Subject } from './shared';
import { publicPublicationStatements } from './subject-metadata';
import { typeExtends } from './type-inheritance';

const operator = 'rezics:operatedBy';
const listing = 'rezics:distributedOn';
const client = 'rezics:clientOf';
const actionClass = buttonVariants({
  variant: 'outline',
  size: 'sm',
  className: 'h-auto min-h-9 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11',
});

function MyCopies({ platformId, locale }: { platformId: string; locale: string }) {
  const session = useSession();
  if (session.state !== 'signed-in') return null;
  const options = { locale: locale as never };
  const href = `/${encodeURIComponent(locale)}/library/copies?${new URLSearchParams({ platformId })}`;
  return (
    <Exposure operation="copy.list">
      <div className="flex min-w-0 flex-wrap gap-2">
        <a className={actionClass} href={href}>
          {m.subject_platform_copies({}, options)}
        </a>
        <a className={actionClass} href={`${href}&status=owned`}>
          {m.subject_platform_owned({}, options)}
        </a>
      </div>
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
    <OverviewSection
      data-slot="platform-overview"
      headingId="platform-overview-title"
      title={m.subject_platform_title({}, options)}
      action={queryClient && <MyCopies platformId={subject.id} locale={locale} />}
    >
      {operators.length > 0 && (
        <dl className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 wrap-anywhere">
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
              className={actionClass}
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
    </OverviewSection>
  );
}
