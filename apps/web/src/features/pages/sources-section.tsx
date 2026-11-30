import { ContentItemFrame, ContentItemHeading, ContentItemTitleLink } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { MetaLine } from '@rezics/ui/meta-line';
import type { OverviewValue } from './overview';
import { viewHref } from './overview-context';
import { anchorClass, headingClass, sectionClass } from './overview-section';
import { ExternalValue, fieldLabel, isRecord, linkClass, linkColor, webUrl, type Sources } from './shared';

/** Cover credit, fact sources and external identifiers, then a link to Details. */
function sourceRecordRow(value: unknown): {
  name: string;
  url: string;
  licence?: { id: string; url?: string };
  attribution?: string;
} | null {
  if (!isRecord(value) || typeof value.name !== 'string' || typeof value.url !== 'string') return null;
  const licence =
    isRecord(value.licence) && typeof value.licence.id === 'string'
      ? {
          id: value.licence.id,
          ...(typeof value.licence.url === 'string' ? { url: value.licence.url } : {}),
        }
      : undefined;
  return {
    name: value.name,
    url: value.url,
    ...(licence ? { licence } : {}),
    ...(typeof value.attribution === 'string' && value.attribution ? { attribution: value.attribution } : {}),
  };
}

export function SourcesSection({
  value,
  sources,
  id = 'subject-sources',
}: {
  value: OverviewValue;
  sources: Sources;
  id?: string;
}) {
  const Link = value.link;
  const credit = sources.credit;
  const records = sources.records.map(sourceRecordRow).filter((record) => record !== null);
  if (!credit && records.length === 0 && sources.urls.length === 0 && sources.identifiers.length === 0) return null;
  const details = viewHref(value, 'details');
  return (
    <section
      id={id}
      data-slot="subject-sources"
      aria-labelledby={`${id}-title`}
      className={`${sectionClass} border-t border-border/60 pt-6 ${anchorClass}`}
    >
      <h2 id={`${id}-title`} className={headingClass}>
        {value.sources}
      </h2>
      <ul className="space-y-1 text-sm break-words">
        {credit && (
          <li>
            <MetaLine
              items={[
                <>
                  <span className="me-2 font-medium text-muted-foreground">{value.cover}</span>© {credit.rightsHolder}
                </>,
                credit.via ? (
                  <>
                    {value.coverVia}{' '}
                    {webUrl(credit.via.url) ? (
                      <a className={`${linkClass} ${linkColor}`} href={credit.via.url}>
                        {credit.via.name}
                      </a>
                    ) : (
                      credit.via.name
                    )}
                  </>
                ) : null,
                credit.license,
              ]}
            />
          </li>
        )}
        {records.map((record, index) => (
          <li key={index} className="min-w-0 [overflow-wrap:anywhere]">
            <ContentItemFrame as="div" className="min-w-0 py-3 sm:py-4">
              <div data-content-item-slot="context" className="mb-2 font-medium text-muted-foreground">
                {value.source}
              </div>
              <ContentItemHeading
                level={3}
                className="min-w-0 text-[17px] leading-snug font-semibold [overflow-wrap:anywhere] sm:text-lg md:text-xl"
              >
                {webUrl(record.url) ? (
                  <ContentItemTitleLink
                    stretch={false}
                    className={`block content-center ${linkClass} ${linkColor} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
                    href={record.url}
                  >
                    {record.name}
                  </ContentItemTitleLink>
                ) : (
                  record.name
                )}
              </ContentItemHeading>
              {(record.licence || record.attribution) && (
                <ListRowControl
                  data-content-item-slot="metadata"
                  className="mt-2 min-w-0 space-y-1 text-sm text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {record.licence && (
                    <p>
                      {value.licence}:{' '}
                      {record.licence.url && webUrl(record.licence.url) ? (
                        <a
                          className={`inline-block max-w-full content-center align-middle ${linkClass} ${linkColor} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
                          href={record.licence.url}
                        >
                          {record.licence.id}
                        </a>
                      ) : (
                        record.licence.id
                      )}
                    </p>
                  )}
                  {record.attribution && <p>{record.attribution}</p>}
                </ListRowControl>
              )}
            </ContentItemFrame>
          </li>
        ))}
        {sources.urls.map((url) => (
          <li key={url}>
            <span className="me-2 font-medium text-muted-foreground">{value.source}</span>
            <ExternalValue value={url} />
          </li>
        ))}
        {sources.identifiers.map(({ label, value: identifier }, index) => (
          <li key={index}>
            <span lang={label.lang} className="me-2 font-medium text-muted-foreground">
              {fieldLabel(label, value.locale).text || value.unlabelled}
            </span>
            {identifier}
          </li>
        ))}
      </ul>
      {details && (
        <p className={`${linkClass} ${linkColor} text-sm font-medium`}>
          <Link href={details}>{value.details}</Link>
        </p>
      )}
    </section>
  );
}
