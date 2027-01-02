import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { recipeEditorEntry } from '../catalogue/recipe-editor-entry';
import { RecipeInstructions } from './recipe-publication/instructions';
import { stepAt } from '../../subject/step-locator';
import { useMemo } from 'react';
import { ChefHat, Clock, MapPin, Users } from 'lucide-react';
import { catalogueEntries } from '../catalogue/catalogue-entry';
import { SubjectGeographyEntry } from '../geography/subject-entry';
import { m } from '../../paraglide/messages.js';
import { eventDateLabel, storySummary } from './event-values';
import { CandidateValue } from './scalar-value';
import { fieldLabel, pageText, type PageLink, type Related, type Subject } from './shared';
import { publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';
import { withSubjectVisitReturn } from './subject-visit-navigation';
import { SubjectListPreview } from './subject-list-preview';

const properties: Record<string, string[]> = {
  'rezics:Benchmark': [
    'rezics:benchmarkScope',
    'rezics:benchmarkMethod',
    'rezics:benchmarkMetric',
    'rezics:versionOfBenchmark',
    'rezics:versionLabel',
    'rezics:includesBenchmark',
    'wdt:P178',
  ],
  'rezics:AIModelRelease': ['rezics:releaseOfAIModel', 'rezics:versionLabel', 'wdt:P178'],
  'schema:Event': [
    'schema:endDate',
    'rezics:storyWork',
    'rezics:eventKind',
    'wdt:P921',
    'schema:location',
    'wdt:P710',
    'rezics:eventWork',
    'schema:superEvent',
    'rezics:previousEvent',
    'wdt:P1542',
  ],
  'schema:Place': ['schema:containedInPlace'],
  'schema:AdministrativeArea': ['schema:containedInPlace'],
  'skos:Concept': ['skos:broader', 'skos:inScheme', 'foaf:focus'],
  'skos:ConceptScheme': ['foaf:focus'],
  'schema:Recipe': ['schema:cookTime', 'schema:recipeYield', 'schema:suitableForDiet'],
  'wd:Q20631656': [
    'schema:exampleOfWork',
    'schema:gamePlatform',
    'schema:inLanguage',
    'schema:translator',
    'schema:publisher',
    'rezics:releaseSupersedes',
  ],
};

type ReferenceProps = {
  subject: Subject;
  related: Related;
  definitions: PublicationDefinitions;
  locale: string;
  link: PageLink;
};

/** Only read the current type's declared fields. The professional view owns the full statements. */
function fields({ subject, definitions, locale }: ReferenceProps, keys: string[]) {
  const type = definitions.types[subject.type];
  return keys.flatMap((key) => {
    const property = definitions.properties[key];
    if (!type?.properties.includes(key) || !property) return [];
    const rows = publicPublicationStatements(subject, key, undefined, locale).filter(
      (row) => row.value.type === 'value' && row.property.id === key && row.property.data_type === property.datatype,
    );
    const label = fieldLabel(pageText(property.labels, locale), locale);
    return rows.length && label.text ? [{ key, label, rows }] : [];
  });
}

export function ReferenceFacts(
  props: ReferenceProps & {
    title: string;
    zone?: string | undefined;
    realm?: string | undefined;
    detailsHref?: string | undefined;
    returnHref?: string | undefined;
  },
) {
  const { subject, related, locale, link: Link, detailsHref, returnHref } = props;
  const referenceLink = useMemo<PageLink>(() => {
    if (!returnHref || subject.type === 'wd:Q20631656') return Link;
    const source = returnHref + '#subject-heading';
    return (anchor) => <Link {...anchor} href={withSubjectVisitReturn(anchor.href, source, locale)} />;
  }, [Link, locale, returnHref, subject.type]);
  const keys = properties[subject.type];
  if (!keys) return null;
  const place = subject.type === 'schema:Place' || subject.type === 'schema:AdministrativeArea';
  const concept =
    subject.type === 'skos:Concept' || subject.type === 'skos:ConceptScheme'
      ? catalogueEntries.concepts({
          id: subject.id,
          label: props.title,
          context: subject.context,
          realm: props.realm,
          locale,
          returnHref: props.returnHref,
        })
      : undefined;
  const items = fields(props, keys);
  if (!items.length && !place && !concept) return null;
  const dense = items.length > 3 && subject.type !== 'wd:Q20631656';
  return (
    <div className="min-w-0 space-y-3 empty:hidden" data-slot="reference-facts">
      {items.length > 0 && (
        <dl className={dense ? 'min-w-0 divide-y divide-border/70' : 'flex min-w-0 flex-wrap gap-x-7 gap-y-3'}>
          {items.map(({ key, label, rows }) => {
            const Icon =
              key === 'schema:cookTime'
                ? Clock
                : key === 'schema:recipeYield'
                  ? Users
                  : key === 'schema:suitableForDiet'
                    ? ChefHat
                    : key === 'schema:location' || key === 'schema:containedInPlace'
                      ? MapPin
                      : undefined;
            return (
              <div
                key={key}
                className={
                  dense
                    ? 'grid min-w-0 items-baseline gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'
                    : 'min-w-0 max-w-full space-y-0.5'
                }
              >
                <dt
                  lang={label.lang}
                  className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground wrap-anywhere"
                >
                  {Icon && <Icon aria-hidden className="size-4" />}
                  {label.text}
                </dt>
                <dd className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 font-medium wrap-anywhere">
                  <SubjectListPreview
                    label={label.text}
                    locale={locale}
                    count={rows.length}
                    limit={3}
                    fullHref={rows.length > 8 ? detailsHref : undefined}
                  >
                    {(n) =>
                      rows.slice(0, n).map((row) => {
                        const target = (
                          <CandidateValue
                            key={row.id}
                            snak={row}
                            related={related}
                            locale={locale}
                            link={referenceLink}
                          />
                        );
                        if (subject.type !== 'schema:Event') return target;
                        const role =
                          key === 'wdt:P710' &&
                          row.qualifiers.find(
                            (part) =>
                              part.property.id === 'wdt:P3831' &&
                              part.value.type === 'value' &&
                              typeof part.value.content === 'string' &&
                              related[part.value.content],
                          );
                        const story = storySummary(
                          row,
                          locale,
                          pageText(props.definitions.properties['rezics:revealAt']?.labels, locale).text,
                        );
                        return (
                          <span key={row.id} className="min-w-0">
                            {eventDateLabel(row, locale) || target}
                            {role && (
                              <span className="font-normal text-muted-foreground">
                                {' ('}
                                <CandidateValue snak={role} related={related} locale={locale} link={referenceLink} />
                                {')'}
                              </span>
                            )}
                            {story && <span className="block text-sm font-normal text-muted-foreground">{story}</span>}
                          </span>
                        );
                      })
                    }
                  </SubjectListPreview>
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {place && <SubjectGeographyEntry subjectId={subject.id} locale={locale} zone={props.zone} />}
      {concept && (
        <a className="inline-flex min-h-10 items-center font-medium underline underline-offset-4" href={concept.href}>
          {concept.label}
        </a>
      )}
    </div>
  );
}

export function RecipeMethod(
  props: ReferenceProps & { documents?: unknown; address?: string | undefined; realm?: string | undefined },
) {
  const { subject, related, locale, link, documents } = props;
  const [ingredients, method] = ['schema:recipeIngredient', 'schema:recipeInstructions'].map(
    (key) => fields(props, [key])[0],
  );
  const cooking =
    subject.context === PAGE_GLOBAL_CONTEXT && !props.realm && (ingredients || fields(props, ['wdt:P186']).length)
      ? recipeEditorEntry({
          id: subject.id,
          label: pageText(subject.labels, locale).text,
          locale,
          context: subject.context,
          previous: new URL(props.address ?? '', 'https://rezics.invalid').searchParams.get('via') ?? undefined,
        })
      : undefined;
  if (!ingredients && !cooking && !method && !stepAt(props.address)) return null;
  const heading = 'text-2xl font-semibold tracking-tight';
  return (
    <div
      className="grid min-w-0 gap-8 md:has-[section+section]:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]"
      data-slot="recipe-publication"
    >
      {(ingredients || cooking) && (
        <section className="min-w-0 space-y-4">
          <h2 className={heading}>{m.recipe_ingredients_heading({}, { locale: locale as never })}</h2>
          {ingredients && (
            <ul className="divide-y divide-border text-base leading-relaxed">
              {ingredients.rows.map((row) => (
                <li key={row.id} className="py-2 first:pt-0 wrap-anywhere">
                  <CandidateValue snak={row} related={related} locale={locale} link={link} />
                </li>
              ))}
            </ul>
          )}
          {cooking && (
            <a
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4"
              href={cooking.href}
            >
              <ChefHat className="size-4 shrink-0" aria-hidden="true" />
              {m.recipe_cook_title({}, { locale: locale as never })}
            </a>
          )}
        </section>
      )}
      {(method || stepAt(props.address)) && (
        <section className="min-w-0 space-y-4">
          {method && (
            <h2 className={heading} lang={method.label.lang}>
              {method.label.text}
            </h2>
          )}
          <RecipeInstructions
            key={method?.rows[0]?.id}
            row={method?.rows[0]}
            definitions={props.definitions}
            {...{ subject, related, locale, documents }}
            realm={props.realm}
            address={props.address}
          />
        </section>
      )}
    </div>
  );
}
