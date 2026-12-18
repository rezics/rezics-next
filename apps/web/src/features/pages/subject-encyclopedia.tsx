import { Fragment, createContext, useContext, type ReactNode } from 'react';
import type { View } from '@rezics/composition';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { subjectViewHref } from '../../subject/subject-href';
import { originalTitle } from '../../subject/language';
import { encyclopediaFieldForFragment, encyclopediaSections } from '../catalogue/encyclopedia-sections';
import { candidateContext } from '../catalogue/candidate-context';
import { AuthoredFieldEntry } from '../catalogue/authored-field-entry';
import { bibliographyIndex, SubjectBibliography } from '../catalogue/subject-bibliography';
import type { SourceField } from '../catalogue/source-fields';
import { detailDestinations, detailSections, detailTitle, type DetailTopic } from './detail-sections';
import { FactRow, FactRows, FactValue } from './fact-rows';
import { OverviewSection } from './overview-section';
import type { SubjectPageData } from './page-model';
import type { PageLink, Related, Subject } from './shared';
import { fieldLabel, pageText } from './shared';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata';
import { viewNavigationHref, type ViewNavigation } from './view-tabs';

export const DetailContext = createContext<{
  navigation?: ViewNavigation | undefined;
  catalogue?: SubjectPageData['catalogue'];
}>({});

const linkStyle =
  'ui-touch-target inline-flex min-w-0 items-center gap-1 text-sm font-medium text-primary wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function detailFieldLabel(property: string, label: ReturnType<typeof pageText>, locale: string) {
  return property === 'schema:contributor'
    ? { text: m.subject_credit_contributors({}, { locale: locale as never }), lang: undefined }
    : fieldLabel(label, locale);
}

/** Match the closed inspector's footprint without mounting sources, links or controls. */
export function FactEvidencePlaceholder({ locale }: { locale: string }) {
  return (
    <div className="ui-touch-target inline-flex items-center gap-1 text-sm text-muted-foreground">
      {m.subject_detail_inspect({}, { locale: locale as never })}
      <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
    </div>
  );
}

/** Only the current statement's disclosed references belong to its inspector. */
export function FactEvidence({
  field,
  label,
  related,
  link,
  locale,
  children,
}: {
  field: SourceField;
  label: string;
  related: Related;
  link: PageLink;
  locale: string;
  children: ReactNode;
}) {
  const o = { locale: locale as never };
  const index = bibliographyIndex([field]);
  return (
    <details className="group/evidence min-w-0 text-sm" data-slot="fact-evidence">
      <NativeDisclosureSummary className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground hover:text-foreground">
        {m.subject_detail_inspect({}, o)}
        <span className="sr-only"> {label}</span>
        {!!index.rows.length && (
          <span className="tabular-nums">
            {' '}
            · {m.sources_references({}, o)} ({index.rows.length})
          </span>
        )}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/evidence:rotate-180" />
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-2 border-s-2 border-border ps-3">
        <SubjectBibliography index={index} related={related} link={link} locale={locale} />
        {children}
      </div>
    </details>
  );
}

function SectionDirectory({ items, locale }: { items: { id: string; title: string }[]; locale: string }) {
  const title = m.subject_detail_outline({}, { locale: locale as never });
  const links = (
    <ol className="min-w-0 text-sm text-muted-foreground">
      {items.map(({ id, title }) => (
        <li key={id}>
          <a
            href={`#${id}`}
            className="ui-touch-target flex items-center py-1 wrap-anywhere underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            {title}
          </a>
        </li>
      ))}
    </ol>
  );
  return (
    <nav
      aria-label={title}
      className="min-w-0 self-start @3xl:sticky @3xl:top-[calc(var(--shell-header-height,4rem)+1rem)] @3xl:max-h-[calc(100dvh-var(--shell-header-height,4rem)-2rem)] @3xl:overflow-y-auto @3xl:border-e @3xl:pe-4"
    >
      <NativeDisclosure
        className="@3xl:hidden"
        label={
          <span className="inline-flex items-center gap-2">
            {title}
            <ChevronDown aria-hidden="true" className="size-4 group-open/disclosure:rotate-180" />
          </span>
        }
      >
        {links}
      </NativeDisclosure>
      <div className="hidden @3xl:block">
        <p className="mb-1 text-sm font-semibold">{title}</p>
        {links}
      </div>
    </nav>
  );
}

export function SubjectEncyclopedia({
  subject,
  title,
  locale,
  rows,
  sourcesId,
  realm,
}: {
  subject: Subject;
  title: string;
  locale: string;
  rows: ReadonlyMap<string, ReactNode>;
  sourcesId?: string | undefined;
  realm?: string | undefined;
}) {
  const o = { locale: locale as never };
  const { navigation, catalogue } = useContext(DetailContext);
  const definitions = subjectCatalogueTagDefinitions(subject, catalogue);
  const identity = { id: subject.id, label: title };
  const returnHref = subjectViewHref(
    identity,
    locale,
    'details',
    realm ? new URLSearchParams({ realm }).toString() : '',
  );
  const origin = { subject: subject.id, context: subject.context, locale, ...(realm ? { realm } : {}), returnHref };
  const properties = definitions?.types[subject.type]?.properties ?? [];
  const narratives = Object.entries(encyclopediaSections).filter(
    ([property]) => properties.includes(property) && definitions?.properties[property]?.datatype === 'document',
  );
  const displayed = new Map(rows);
  const original = originalTitle(subject);
  if (original && original.text !== title && !subject.statements['schema:name']?.length) {
    displayed.set(
      'schema:name',
      <FactRow key="original" label={m.subject_detail_original({}, o)}>
        <FactValue lang={original.lang}>{original.text}</FactValue>
      </FactRow>,
    );
  }
  for (const [property, resolution] of Object.entries(subject.resolution ?? {})) {
    if (resolution !== 'unresolved') continue;
    const definition = definitions?.properties[property];
    const label = detailFieldLabel(property, pageText(definition?.labels, locale), locale);
    if (!label.text || !properties.includes(property)) continue;
    // A relationship can have an unresolved slot next to selected ones. Never invent a winning target.
    const compare = !realm && subject.context === candidateContext && !definition?.relation;
    displayed.set(
      property,
      <Fragment key={property}>
        {rows.get(property)}
        <FactRow label={label.text} labelLang={label.lang}>
          <FactValue className="text-muted-foreground">
            {m.people_facts_unresolved({}, o)}
            {compare && (
              <a
                className={linkStyle + ' ms-2'}
                href={`${returnHref}?${new URLSearchParams({ candidateField: property })}#candidate-review`}
              >
                {m.sources_compare({}, o)}
              </a>
            )}
          </FactValue>
        </FactRow>
      </Fragment>,
    );
  }
  const sections = detailSections(
    subject.type,
    displayed,
    (property) =>
      subject.statements[property]?.[0]?.property.data_type ?? definitions?.properties[property]?.datatype ?? '',
  );
  const items = sections.map(({ topic }) => ({
    id: `detail-${topic}`,
    title: detailTitle(topic, subject.type, locale),
  }));
  const sectionOrigin = (fragment: string) =>
    items.some(({ id }) => fragment === `#${id}`) ? { ...origin, returnHref: returnHref + fragment } : origin;
  const directory = sourcesId ? [...items, { id: sourcesId, title: m.subject_sources({}, o) }] : items;
  const showDirectory = sections.length > 1;
  const destinations = new Map<View, ReactNode>();
  if (navigation) {
    for (const { view } of navigation.tabs) {
      if (
        ![
          'credits',
          'characters',
          'contents',
          'relations',
          'editions',
          'releases',
          'gallery',
          'requirements',
          'works',
          'appearances',
        ].includes(view)
      )
        continue;
      destinations.set(
        view,
        <a key={view} href={viewNavigationHref(navigation, view)} className={linkStyle}>
          {m.subject_view_all({ label: navigation.labels.names[view] }, o)}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
        </a>,
      );
    }
  }
  function actions(topic: DetailTopic, id: string) {
    const links: ReactNode[] = [];
    for (const view of detailDestinations[topic] ?? []) {
      if (topic === 'creation' && sections.some((section) => section.topic === 'credits')) continue;
      if (destinations.has(view)) links.push(destinations.get(view));
      destinations.delete(view);
    }
    const property = encyclopediaFieldForFragment(`#${id}`);
    if (property && narratives.some(([field]) => field === property) && rows.has(property)) {
      links.push(
        <AuthoredFieldEntry
          key={property}
          id={subject.id}
          title={title}
          locale={locale}
          property={property}
          label={m.subject_detail_revise({}, o)}
          origin={sectionOrigin(encyclopediaSections[property])}
        />,
      );
    }
    return links.length ? (
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2">{links}</div>
    ) : undefined;
  }
  const missing = narratives.filter(([property]) => !displayed.has(property));
  const body = sections.map(({ topic, content }, i) => {
    const { id, title } = items[i]!;
    return (
      <OverviewSection
        key={id}
        id={id}
        headingId={`${id}-heading`}
        title={title}
        action={actions(topic, id)}
        className="scroll-mt-32 space-y-2"
        data-slot="detail-section"
        headingClassName="text-xl font-semibold tracking-tight"
      >
        <FactRows data-slot="subject-facts">{content}</FactRows>
      </OverviewSection>
    );
  });
  return (
    <div className="@container min-w-0" data-slot="subject-encyclopedia">
      <div
        className={
          showDirectory ? 'grid min-w-0 gap-5 @3xl:grid-cols-[minmax(10rem,1fr)_minmax(0,3fr)] @3xl:gap-8' : 'min-w-0'
        }
      >
        {showDirectory && <SectionDirectory items={directory} locale={locale} />}
        <div className="min-w-0 space-y-8">
          {body.length ? body : <p className="text-muted-foreground">{m.subject_detail_empty({}, o)}</p>}
          {!!missing.length && (
            <NativeDisclosure label={m.subject_detail_add({}, o)}>
              <div className="flex min-w-0 flex-wrap gap-2">
                {missing.map(([property, fragment]) => (
                  <AuthoredFieldEntry
                    key={property}
                    id={subject.id}
                    title={title}
                    locale={locale}
                    property={property}
                    origin={sectionOrigin(fragment)}
                    label={
                      fieldLabel(pageText(definitions?.properties[property]?.labels, locale), locale).text || undefined
                    }
                  />
                ))}
              </div>
            </NativeDisclosure>
          )}
          {!!destinations.size && (
            <nav aria-label={m.subject_more_views({}, o)} className="flex flex-wrap gap-x-5 border-t pt-3">
              {[...destinations.values()]}
            </nav>
          )}
        </div>
      </div>
    </div>
  );
}
