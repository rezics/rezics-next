import { useMemo } from 'react';
import { isWatchDestination } from '../catalogue/watch-evidence';
import { sourceFact } from '../catalogue/source-fields';
import { SubjectNotes } from '../catalogue/subject-notes';
import { SubjectBibliography, bibliographyIndex } from '../catalogue/subject-bibliography';
import { SubjectResourceLinks } from '../catalogue/subject-resource-links';
import { SynopsisFootnoteOutlet } from './synopsis-footnotes';
import { useGallerySource } from '../catalogue/subject-artwork/preview-source';
import { CoverCreditLine } from '@rezics/ui/cover';
import { m } from '../../paraglide/messages.js';
import { coverSource } from '../../media/summary';
import { isRecord, webUrl, type OverviewSources as Sources } from './shared';
import { anchorClass, OverviewSection } from './overview-section';
import { viewHref, type OverviewValue } from './overview-context';
import { useSynopsisSources } from './synopsis-sources';
import { SUMMARY_PROPERTY } from './subject-summary-reading/contract';

/** Reviewed records retain their own licence and attribution, independently of references. */
function sourceRecordRow(value: unknown): {
  name: string;
  url: string;
  watchDestination: boolean;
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
    watchDestination: value.watchDestination === true,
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
  const profile = value.account && value.profile?.id === value.account.id ? value.profile : undefined;
  const credit = profile ? coverSource(profile.avatar) : sources.credit;
  const gallerySource = useGallerySource(value.locale);
  const active = useSynopsisSources();
  const imageLabel = profile
    ? m.settings_profile_avatar({}, { locale: value.locale as never })
    : value.labels.cover.credit || value.cover;
  const records = sources.records.map(sourceRecordRow).filter((record) => record !== null);
  const { selection } = sources;
  const primary = selection && selection.id === value.subject;
  const synopsis = primary ? active : undefined;
  const fields = useMemo(() => {
    if (!selection) return [];
    if (!synopsis) return selection.fields;
    const rest = selection.fields.filter(({ property }) => property !== SUMMARY_PROPERTY);
    if (!synopsis.statement) return rest;
    const facts = sourceFact(synopsis.statement, selection.related, selection.labelFor, true, selection.watches);
    return [{ property: SUMMARY_PROPERTY, label: selection.labelFor(SUMMARY_PROPERTY), facts }, ...rest];
  }, [selection, synopsis]);
  const options = { locale: value.locale as never };
  const reading = selection && { related: selection.related, locale: value.locale, link: Link };
  const detail = primary && selection?.detailSources?.id === id ? selection.detailSources : undefined;
  const bibliography = useMemo(() => detail?.bibliography ?? bibliographyIndex(fields, true), [detail, fields]);
  const references = bibliography.rows.length > 0;
  const anchorPrefix = `${id}-reference-`;
  const footnotes =
    detail?.footnotes || synopsis?.document?.doc.content?.some((block) => block.type === 'footnoteDefinition');
  const credits = !!credit || !!gallerySource || records.length > 0;
  const href = primary && viewHref(value, 'sources');
  const full = href && (fields.length || credits || synopsis?.content || footnotes) ? href : null;
  const visit = JSON.stringify([
    selection?.id,
    selection?.revision,
    value.context?.id,
    value.realm,
    value.cacheReader,
    value.locale,
    value.reader.spoilerLevel,
    synopsis?.statement?.id,
  ]);
  if (href && !full && value.readingView) {
    // A profile's own biography is not a catalogue statement. Identify the linked entry explicitly.
    const subject = profile?.subject;
    if (value.account && (!subject || subject.id !== value.subject)) return null;
    return (
      <Link href={href} className="ui-touch-target text-sm font-medium text-primary underline underline-offset-4">
        {subject ? m.profile_reading_sources({ name: subject.label }, options) : m.sources_open_detail({}, options)}
      </Link>
    );
  }
  if (!credits && !full && !fields.length && !synopsis?.content && !footnotes) return null;
  return (
    <OverviewSection
      id={id}
      data-slot="subject-sources"
      headingId={`${id}-title`}
      title={value.sources}
      headingClassName="text-xl font-semibold tracking-tight in-data-[heading-scale=lg]:text-2xl"
      href={full && references ? `${full}#references` : full}
      link={Link}
      className={`space-y-5 border-t border-border/60 pt-5 ${anchorClass}`}
    >
      {reading && (
        <>
          <SubjectNotes
            key={visit}
            {...reading}
            fields={fields}
            preview={{
              anchorPrefix,
              numbers: bibliography.numbers,
              notes: detail?.notes,
              notePrefix: detail?.notePrefix,
            }}
          >
            {footnotes && <SynopsisFootnoteOutlet />}
          </SubjectNotes>
          {(references || synopsis?.content) && (
            <div className="min-w-0 space-y-2">
              {references && <h3 className="text-base font-medium">{m.sources_references({}, options)}</h3>}
              {references && (
                <SubjectBibliography key={visit} {...reading} anchorPrefix={anchorPrefix} index={bibliography} />
              )}
              {synopsis?.content}
            </div>
          )}
          <SubjectResourceLinks {...reading} fields={fields} preview />
        </>
      )}
      {credits && (
        <div className={selection ? 'space-y-2 border-t border-border/60 pt-4' : undefined}>
          {selection && <h3 className="text-base font-medium">{m.sources_credits({}, options)}</h3>}
          <ul
            data-slot="source-credits"
            aria-label={m.sources_credits({}, options)}
            className="min-w-0 space-y-2 text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]"
          >
            {credit && (
              <li>
                <CoverCreditLine credit={credit} label={imageLabel} via={value.coverVia} />
              </li>
            )}
            {gallerySource}
            {records.map((record, index) => (
              <li key={index}>
                <h3 className="inline font-medium text-foreground">
                  {webUrl(record.url) &&
                  !record.watchDestination &&
                  !isWatchDestination(selection?.watches, record.url) ? (
                    <a
                      className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      rel="noopener noreferrer nofollow"
                      href={record.url}
                    >
                      <bdi>{record.name}</bdi>
                    </a>
                  ) : (
                    <bdi>{record.name}</bdi>
                  )}
                </h3>
                {record.licence && (
                  <span>
                    {' · '}
                    {value.licence}{' '}
                    {record.licence.url &&
                    webUrl(record.licence.url) &&
                    !isWatchDestination(selection?.watches, record.licence.url) ? (
                      <a
                        className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        rel="noopener noreferrer nofollow"
                        href={record.licence.url}
                      >
                        <bdi>{record.licence.id}</bdi>
                      </a>
                    ) : (
                      <bdi>{record.licence.id}</bdi>
                    )}
                  </span>
                )}
                {record.attribution && (
                  <>
                    {' '}
                    · <bdi>{record.attribution}</bdi>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </OverviewSection>
  );
}
