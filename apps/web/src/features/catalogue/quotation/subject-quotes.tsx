import { ContentSectionTitleLink } from '@rezics/ui/content-section';
import { useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { subjectHref } from '../../../subject/subject-href';
import { candidateContext } from '../candidate-context';
import { catalogueEntries } from '../catalogue-entry';
import { readPublicQuoteTitles } from './actions';
import { AddQuote } from './add-quote';
import { QuoteAction, type QuoteTransport } from './quote-action';
import { quotationOrigin, quotationUnsupportedText } from './entry';

type SubjectQuoteProps = {
  id: string;
  title: string;
  subjectType?: string | undefined;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
  transport?: QuoteTransport & { titles: QuoteTitlesRead };
};

type QuoteTitlesRead = (id: string, signal: AbortSignal) => Promise<{ id: string; label: string | null }[] | null>;
const readTitles: QuoteTitlesRead = (id, signal) => readPublicQuoteTitles({ data: id, signal });

function QuoteTitles({
  id,
  locale,
  returnTo,
  read = readTitles,
}: {
  id: string;
  locale: string;
  returnTo?: string | undefined;
  read?: QuoteTitlesRead | undefined;
}) {
  const [titles, setTitles] = useState<{ id: string; label: string | null }[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    void read(id, controller.signal).then(
      (rows) => {
        if (!controller.signal.aborted) setTitles(rows);
      },
      () => {
        if (!controller.signal.aborted) setTitles(null);
      },
    );
    return () => controller.abort();
  }, [id, read]);
  if (!titles?.length) return null;
  return (
    <ul className="min-w-0 divide-y divide-border">
      {titles.map(({ id, label }, index) => {
        const entry = catalogueEntries.quotations({ id, label: label ?? '', locale, returnTo });
        if (!('href' in entry)) return null;
        return (
          <li key={id} className="py-1">
            <a
              className="ui-touch-target inline-flex items-center text-destination wrap-anywhere hover:underline"
              href={entry.href}
            >
              {!label || titles.filter((row) => row.label === label).length > 1
                ? [m.quotation_selected({ id: String(index + 1) }, { locale: locale as never }), label]
                    .filter(Boolean)
                    .join(' · ')
                : label}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function SubjectQuotes({
  id,
  title,
  subjectType,
  locale,
  context,
  realm,
  returnTo,
  transport,
}: SubjectQuoteProps) {
  const [revision, setRevision] = useState(0);
  const onPublished = () => setRevision((value) => value + 1);
  const o = { locale: locale as never };
  const origin = returnTo === undefined ? undefined : quotationOrigin(returnTo, id, locale, context);
  const entry = catalogueEntries.quotations({ id, label: title, locale, context, realm, returnTo: origin });
  const global = 'href' in entry && (!context || context === candidateContext);
  return (
    <section data-slot="subject-quotes" aria-label={entry.label} className="min-w-0 space-y-2">
      {'href' in entry ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <ContentSectionTitleLink href={entry.href} className="text-lg font-semibold tracking-tight">
            {m.quote_heading({}, o)}
          </ContentSectionTitleLink>
          {global &&
            (transport ? (
              <QuoteAction
                subjectType={subjectType}
                key={id}
                id={id}
                onPublished={onPublished}
                title={title}
                locale={locale}
                returnTo={entry.href}
                {...transport}
              />
            ) : (
              <AddQuote
                subjectType={subjectType}
                key={id}
                id={id}
                onPublished={onPublished}
                title={title}
                locale={locale}
                returnTo={entry.href}
              />
            ))}
        </div>
      ) : (
        <div className="space-y-1 text-sm">
          <p role="status" className="text-muted-foreground">
            {quotationUnsupportedText(entry.unsupported, locale)}
          </p>
          {entry.generalHref && (
            <a className="underline underline-offset-4" href={entry.generalHref}>
              {m.quotation_entry_general({}, o)}
            </a>
          )}
        </div>
      )}
      {global && (
        <QuoteTitles
          read={transport?.titles}
          key={id + revision}
          id={id}
          locale={locale}
          returnTo={origin ?? subjectHref({ id, label: title }, locale).href}
        />
      )}
    </section>
  );
}
