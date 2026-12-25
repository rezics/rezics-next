import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown, ExternalLink, MapPin } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Reader } from '../../../subject/reader';
import { subjectHref } from '../../../subject/subject-href';
import type { SubjectPageData } from '../../pages/page-model';
import { fieldLabel, pageText, type Related, type Subject } from '../../pages/shared';
import { publicPublicationStatements } from '../../pages/subject-metadata';
import { addressedMusicSubject } from '../music-navigation';
import { releaseUuid } from '../release-fidelity/model';
import { musicEventLocation } from './model';

/** The event lead uses only named places already disclosed in the same Subject read. */
export function eventPlaces(
  { subject, related }: { subject: Subject; related: Related },
  catalogue: SubjectPageData['catalogue'],
  reader: Reader,
  locale: string,
  realm?: string,
) {
  const property = 'schema:location';
  if (
    catalogue?.state !== 'released' ||
    !catalogue.definitions ||
    !catalogue.digest ||
    catalogue.type !== subject.type ||
    !catalogue.directions?.some(
      (d) =>
        d.property === property &&
        d.direction === 'forward' &&
        d.state === 'admitted' &&
        d.release === catalogue.digest,
    )
  )
    return null;
  const location = musicEventLocation(catalogue.definitions, subject.type);
  if (!location) return null;
  const label = fieldLabel(pageText(location.labels, locale), locale);
  if (!label.text) return null;
  const seen = new Set<string>();
  const places = publicPublicationStatements(subject, property, reader, locale).flatMap((statement) => {
    if (
      statement.property.id !== property ||
      statement.property.data_type !== 'wikibase-item' ||
      statement.value.type !== 'value' ||
      typeof statement.value.content !== 'string'
    )
      return [];
    const value = statement.value.content;
    if (!releaseUuid.test(value)) return [];
    const place = related[value];
    if (!place?.type || !location.admits(place.type)) return [];
    const title = pageText(place.labels, locale);
    const id = place.redirect ?? value;
    if (!title.text.trim() || !releaseUuid.test(id) || seen.has(id)) return [];
    seen.add(id);
    return [
      <a
        key={id}
        href={addressedMusicSubject(subjectHref({ id, label: title.text }, locale).href, subject.context, realm)}
        target="_blank"
        rel="noopener"
        className="ui-touch-target inline-flex max-w-full min-w-0 items-center gap-1 font-medium text-primary underline-offset-4 hover:underline"
        aria-description={m.catalogue_context_new_tab({}, { locale: locale as never })}
      >
        <bdi lang={title.lang} className="min-w-0 wrap-anywhere">
          {title.text}
        </bdi>
        <ExternalLink aria-hidden className="size-3 shrink-0" />
      </a>,
    ];
  });
  if (!places.length) return null;
  const pin = <MapPin aria-hidden className="size-3.5 shrink-0" />;
  if (places.length === 1)
    return (
      <span className="inline-flex min-w-0 items-center gap-1" data-slot="event-places">
        {pin}
        <span className="sr-only" lang={label.lang}>
          {label.text}
        </span>
        {places}
      </span>
    );
  return (
    <details className="group/places min-w-0" data-slot="event-places">
      <NativeDisclosureSummary className="ui-control-sm inline-flex w-fit cursor-pointer items-center gap-1 font-medium text-foreground">
        {pin}
        <span lang={label.lang}>
          {label.text} ({places.length})
        </span>
        <ChevronDown aria-hidden className="size-3.5 group-open/places:rotate-180" />
      </NativeDisclosureSummary>
      <ul className="space-y-2 py-2">
        {places.map((place) => (
          <li key={place.key}>{place}</li>
        ))}
      </ul>
    </details>
  );
}
