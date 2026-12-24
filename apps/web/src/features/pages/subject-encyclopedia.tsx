import { Fragment, createContext, useContext, type ReactNode } from 'react';
import type { View } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { originalTitle } from '../../subject/language';
import { detailDestinations, editionView, detailSections, detailTitle, type DetailTopic } from './detail-sections';
import { FactRow, FactRows, FactValue } from './fact-rows';
import { OverviewSection } from './overview-section';
import type { SubjectPageData } from './page-model';
import type { Subject } from './shared';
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
}: {
  subject: Subject;
  title: string;
  locale: string;
  rows: ReadonlyMap<string, ReactNode>;
  sourcesId?: string | undefined;
}) {
  const o = { locale: locale as never };
  const { navigation, catalogue } = useContext(DetailContext);
  const definitions = subjectCatalogueTagDefinitions(subject, catalogue);
  const properties = definitions?.types[subject.type]?.properties ?? [];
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
    displayed.set(
      property,
      <Fragment key={property}>
        {rows.get(property)}
        <FactRow label={label.text} labelLang={label.lang}>
          <FactValue className="text-muted-foreground">{m.people_facts_unresolved({}, o)}</FactValue>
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
          {navigation.labels.names[view]}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
        </a>,
      );
    }
  }
  function sectionLinks(topic: DetailTopic) {
    let href: string | undefined;
    const links: ReactNode[] = [];
    for (const view of detailDestinations[topic] ?? []) {
      if (topic === 'creation' && sections.some((section) => section.topic === 'credits')) continue;
      if (!navigation || !destinations.has(view)) continue;
      if ((topic === 'editions' ? editionView(subject.type) : topic) === view) {
        href = viewNavigationHref(navigation, view);
      } else links.push(destinations.get(view));
      destinations.delete(view);
    }
    const action = links.length ? (
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-4 gap-y-2">{links}</div>
    ) : undefined;
    return { href, action };
  }
  const body = sections.map(({ topic, content }, i) => {
    const { id, title } = items[i]!;
    return (
      <OverviewSection
        key={id}
        id={id}
        headingId={`${id}-heading`}
        title={title}
        {...sectionLinks(topic)}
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
          {body.length ? (
            body
          ) : sourcesId ? null : (
            <p className="text-muted-foreground">{m.subject_detail_empty({}, o)}</p>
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
