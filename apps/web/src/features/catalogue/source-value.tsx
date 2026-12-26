import { ExternalLink } from 'lucide-react';
import type { ComponentProps } from 'react';
import { ReadingOverviewContext } from '../pages/reading-overview';
import { m } from '../../paraglide/messages.js';
import { getLocale, isLocale } from '../../paraglide/runtime.js';
import type { SourceFact } from './source-fields';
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
}: Omit<ComponentProps<typeof CandidateValue>, 'snak'> & { fact: SourceFact }) {
  const options = { locale: isLocale(reading.locale) ? reading.locale : getLocale() };
  if (fact.display === 'document') return m.sources_authored({}, options);
  if (fact.display === 'media') return m.sources_media({}, options);
  return <SourceValue {...reading} snak={fact.snak} />;
}

/** Only for a cited address admitted by catalogueWebUrl. Keep the path when the source has no title. */
export function CitationAddress({ url, titled }: { url: URL; titled?: boolean }) {
  return (
    <a
      className="ui-touch-target min-w-0 text-primary underline underline-offset-4 wrap-anywhere"
      href={url.href}
      title={url.href}
      rel="noopener noreferrer nofollow"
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
