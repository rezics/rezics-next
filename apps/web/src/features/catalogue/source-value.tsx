import { catalogueWebUrl } from '@rezics/definitions/contract';
import type { PageLink } from '../pages/shared';
import { ExternalLink } from 'lucide-react';
import type { ComponentProps } from 'react';
import { ReadingOverviewContext } from '../pages/reading-overview';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import type { SourceFact, SourcePart } from './source-fields';
import { CandidateValue } from '../pages/scalar-value';

/** Public reading keeps the declared precision. Unsupported calendars and uncertain dates retain the full notation. */
export function SourceValue(props: ComponentProps<typeof CandidateValue>) {
  return (
    <ReadingOverviewContext.Provider value>
      <CandidateValue {...props} />
    </ReadingOverviewContext.Provider>
  );
}

export function SourceFactValue({
  fact,
  ...reading
}: Pick<ComponentProps<typeof CandidateValue>, 'locale' | 'related'> & { fact: SourceFact; link: PageLink }) {
  const options = { locale: isLocale(reading.locale) ? reading.locale : getLocale() };
  if (fact.display === 'document') return m.sources_authored({}, options);
  if (fact.display === 'media') return m.sources_media({}, options);
  return <SourceValue {...reading} snak={fact.snak} />;
}

/** Only for a cited address admitted by catalogueWebUrl. Keep the path when the source has no title. */
export function CitationAddress({
  url,
  titled,
  openInNewTab,
  watchDestination,
}: {
  url: URL;
  titled?: boolean;
  openInNewTab?: boolean;
  watchDestination?: boolean | undefined;
}) {
  if (watchDestination)
    return (
      <bdi dir="ltr" className="wrap-anywhere">
        {url.href}
      </bdi>
    );
  return (
    <a
      className="ui-touch-target min-w-0 text-primary underline underline-offset-4 wrap-anywhere"
      href={url.href}
      title={url.href}
      rel="noopener noreferrer nofollow"
      target={openInNewTab ? '_blank' : undefined}
      dir="ltr"
    >
      <span>
        {url.protocol === 'http:' && 'http://'}
        {titled ? url.host : url.host + (url.pathname === '/' ? '' : url.pathname) + url.search + url.hash}
        <ExternalLink aria-hidden="true" className="ms-1 inline size-3 align-baseline" />
      </span>
    </a>
  );
}

export function CitationPart({
  part,
  openInNewTab = false,
  related,
  locale,
  link,
}: {
  part: SourcePart;
  openInNewTab?: boolean;
  related: ComponentProps<typeof SourceValue>['related'];
  locale: string;
  link: PageLink;
}) {
  const { property, value } = part.snak;
  const url =
    property.id === 'schema:url' && property.data_type === 'url' && value.type === 'value'
      ? catalogueWebUrl(value.content)
      : undefined;
  return (
    <div dir="auto" className="min-w-0 text-sm leading-relaxed wrap-anywhere">
      {part.label.text && (
        <bdi
          lang={part.label.lang}
          className={url && part.label.text.toUpperCase() === 'URL' ? 'sr-only' : 'text-muted-foreground'}
        >
          {part.label.text}
        </bdi>
      )}{' '}
      {url ? (
        <CitationAddress url={url} watchDestination={part.snak.watchDestination} openInNewTab={openInNewTab} />
      ) : (
        <bdi>
          <SourceValue snak={part.snak} related={related} locale={locale} link={link} />
        </bdi>
      )}
    </div>
  );
}

export function FactCitations({
  fact,
  related,
  locale,
  link,
  numbers,
  selected,
  openInNewTab = false,
}: {
  fact: SourceFact;
  related: ComponentProps<typeof SourceValue>['related'];
  locale: string;
  link: PageLink;
  openInNewTab?: boolean;
  selected?: number | undefined;
  numbers?: Pick<Map<SourcePart[], number>, 'get'>;
}) {
  const o = { locale: isLocale(locale) ? locale : getLocale() };
  return fact.citations.length ? (
    <ol
      aria-label={m.sources_citations({}, o)}
      className="min-w-0 list-decimal space-y-2 ps-5 marker:text-muted-foreground"
    >
      {fact.citations.map((citation, i) => (
        <li
          key={i}
          value={numbers?.get(citation)}
          aria-current={i === selected && fact.citations.length > 1 ? 'true' : undefined}
          className="min-w-0 aria-[current=true]:border-s-2 aria-[current=true]:border-primary aria-[current=true]:ps-3"
        >
          {i === selected && fact.citations.length > 1 && (
            <p className="font-medium">{m.sources_selected_citation({}, o)}</p>
          )}
          {citation.map((part, j) => (
            <CitationPart
              key={j}
              openInNewTab={openInNewTab}
              part={part}
              related={related}
              locale={locale}
              link={link}
            />
          ))}
        </li>
      ))}
    </ol>
  ) : (
    <p className="text-sm text-muted-foreground">{m.sources_no_citations({}, o)}</p>
  );
}
