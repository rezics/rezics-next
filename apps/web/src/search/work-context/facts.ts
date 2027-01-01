import { isBookCount } from '../../subject/book-count-properties';
import { pickText } from '@rezics/composition';
import { EDITION_CARD_PROPERTIES } from '@rezics/filter';
import { fallbackListFactProperties, fallbackListPresentation, parseListPresentation } from '@rezics/ui/cover';
import { m } from '../../paraglide/messages.js';
import { coverSubject } from '../../media/summary';
import { listKeyFacts } from '../../media/type-presentation';
import { bookLengthLabels } from '../book-length';
import { languageDisplayName } from '../language-display-name';
import type { Fact, ResultHit, ResultPresentation } from '../results';
import { hitCalendarDate } from '../release-search-date';

export function gameIdentity(type: string) {
  return type === 'schema:VideoGame' || type === 'wd:Q20631656' || type === 'wd:Q209163';
}

/** Metadata already admitted by Search's definition read; this adapter performs no reads. */
export type ResultFactDefinitions = Readonly<Record<string, { labels?: Record<string, string> }>>;

export function resultFactLabel(property: string, definitions: ResultFactDefinitions | undefined, locale: string) {
  const labels = definitions && Object.hasOwn(definitions, property) ? definitions[property]?.labels : undefined;
  const picked = pickText(labels ?? {}, locale);
  // A property name never grows with a creator list or a catalogue label's length.
  const characters = Array.from(picked.text.slice(0, 194));
  return {
    text: characters.length > 96 ? `${characters.slice(0, 95).join('')}…` : picked.text,
    ...(picked.lang ? { lang: picked.lang } : {}),
  };
}

/** Keep the selected property's identity alongside its recorded date and precision. */
function resultDateFact(facts: Readonly<Record<string, readonly Fact[]>> | undefined, properties: readonly string[]) {
  for (const property of properties.slice(0, 4)) {
    const date = hitCalendarDate(facts, [property]);
    if (date) return { property, date };
  }
  return undefined;
}

/** Rows and page analysis use the same admitted values, presentation and display bounds. */
export function resultPreview(
  hit: ResultHit,
  title: string,
  {
    locale,
    yearProperties,
    factDefinitions,
    listPresentationFor,
  }: Pick<ResultPresentation, 'locale' | 'yearProperties' | 'factDefinitions' | 'listPresentationFor'>,
) {
  const subject = coverSubject(hit.id, title, hit.summary, hit.type);
  const releasedPresentation =
    parseListPresentation(hit.listPresentation) ?? parseListPresentation(listPresentationFor?.(subject.types));
  const listPresentation = releasedPresentation ?? fallbackListPresentation(subject.types);
  const literary = hit.type === 'schema:Book' || hit.type === 'bf:Instance';
  // A public catalogue page can arrive before its display definitions. Keep the date in
  // the same place in both cases, independent of whether it belongs in the scanning view.
  const game = gameIdentity(hit.type);
  const dateProperties =
    (literary && !yearProperties.length) || game || hit.type === 'rezics:SoftwareRelease'
      ? ['schema:datePublished']
      : yearProperties;
  const dateFact = resultDateFact(hit.facts, dateProperties);
  const keys = game
    ? ['wdt:P178', 'schema:gamePlatform', 'schema:genre', 'schema:exampleOfWork']
    : (releasedPresentation?.keyFacts ?? fallbackListFactProperties(subject.types));
  const cue =
    hit.type === 'schema:Book' ? 'schema:genre' : hit.type === 'bf:Instance' ? 'schema:inLanguage' : undefined;
  const factProperties =
    cue && hit.facts?.[cue] && keys && !keys.includes(cue)
      ? [...keys.filter((key) => !isBookCount(key) && !dateProperties.includes(key)), cue]
      : keys;
  const lengths = bookLengthLabels(hit.type, locale, (property) => {
    if (hit.summary && (hit.summary.id !== hit.id || hit.summary.type !== hit.type)) return;
    const values = hit.facts?.[property];
    const value = values?.length === 1 ? values[0] : undefined;
    return value?.kind === 'quantity' ? value : undefined;
  });
  // Keep each native item target attached while reusing the shared formatter and its four-value cap.
  const grouped = (factProperties ?? Object.keys(hit.facts ?? {}))
    .slice(0, 4)
    .filter((property) => !literary || (!isBookCount(property) && property !== 'schema:keywords'))
    .map((property) =>
      (hit.facts?.[property] ?? []).slice(0, 3).flatMap((value) =>
        listKeyFacts({ [property]: [value] }, [property], dateProperties, locale).map((formatted) => ({
          ...formatted,
          ...(property === 'schema:inLanguage' &&
            value.kind === 'code' && { text: languageDisplayName(value.value, locale) }),
          sameWorkTitle:
            property === 'schema:exampleOfWork' &&
            hit.facts?.[property]?.length === 1 &&
            value.kind === 'item' &&
            value.id !== hit.id &&
            formatted.text === title,
          propertyLabel:
            property === 'schema:genre' && hit.type === 'schema:Book'
              ? { text: m.search_book_facet_genre({}, { locale: locale as never }), lang: locale }
              : property === 'rezics:licenseName' &&
                  (hit.type === 'rezics:CreativeAsset' || hit.type === 'rezics:AssetVersion')
                ? { text: m.asset_search_licence({}, { locale: locale as never }), lang: locale }
                : resultFactLabel(property, factDefinitions, locale),
          ...(value.kind === 'item' ? { id: value.id } : {}),
          ...(value.kind === 'code' ? { code: value.value } : {}),
        })),
      ),
    );
  // Preserve every literary cue before filling the remaining places with extra values.
  // Keep the source order within and between roles (e.g. joint authors).
  let remaining = 4;
  let roles = grouped.filter((group) => group.length).length;
  const facts = grouped.flatMap((group) => {
    if (!group.length) return [];
    roles--;
    const kept = group.slice(0, remaining - (literary || game ? roles : 0));
    remaining -= kept.length;
    return kept;
  });
  // A printing may identify its own contributors independently of its parent Work and date.
  if (
    hit.type === 'bf:Instance' &&
    hit.editionDetails &&
    (!hit.summary || (hit.summary.id === hit.id && hit.summary.type === hit.type))
  ) {
    const options = { locale: locale as never };
    for (const property of EDITION_CARD_PROPERTIES) {
      const item = hit.editionDetails[property];
      if (!item || facts.some((fact) => fact.property === property)) continue;
      const label = pickText(item.labels, locale);
      if (!label.text.trim()) continue;
      const role =
        property === 'schema:translator'
          ? m.literary_edition_compare_translator({}, options)
          : property === 'schema:publisher'
            ? m.literary_edition_catalogue_publisher({}, options)
            : m.literary_edition_compare_format({}, options);
      facts.push({
        property,
        text: label.text,
        ...(label.lang && { lang: label.lang }),
        id: item.id,
        propertyLabel: { text: role, lang: locale },
        sameWorkTitle: false,
      });
    }
  }
  return { subject, listPresentation, facts, lengths, dateFact };
}
