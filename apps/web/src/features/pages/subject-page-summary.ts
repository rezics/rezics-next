import {
  relatedWorkProperties,
  documentRead,
  planReads,
  platformRegistry,
  type CompositionDocument,
} from '@rezics/composition';
import type { PublicFigure } from './subject-ratings';
import { originalLanguage } from '../../subject/language';
import { keepSearch, subjectHref } from '../../subject/subject-href';
import { m } from '../../paraglide/messages.js';
import { contextHref } from './context-navigation';
import { publicSubjectReference, serializeJsonLd, subjectJsonLd } from './jsonld';
import { holderItems } from './overview-holder-items';
import { pageContext, type SubjectPageData } from './page-model';
import { recipePublicationReading } from './recipe-publication/model';
import { subjectBody } from './subject-read';
import { addAssetMetadata, assetSchemaFields, isAssetProfile } from './asset-publication';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { isRecord, pageText } from './shared';

/** Composition relation reads plus admitted item statements, preserving the values visible on this page. */
export function pageRelationProperties(page: SubjectPageData): string[] {
  const reads = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page)).reads;
  const planned = Object.values(reads).flatMap((read) =>
    read.kind === 'links' || read.kind === 'relations'
      ? [read.property]
      : read.kind === 'relatedWorks'
        ? [...relatedWorkProperties]
        : [],
  );
  const statements = subjectBody(page)?.subject.statements ?? {};
  const disclosed = Object.entries(statements).flatMap(([property, rows]) =>
    (rows ?? []).some(
      (statement) =>
        isRecord(statement) && isRecord(statement.property) && statement.property.data_type === 'wikibase-item',
    )
      ? [property]
      : [],
  );
  return [
    ...new Set([
      ...planned,
      ...disclosed,
      ...(page.document.content[0]?.type === 'RelatedWorks'
        ? (page.streams?.entries.map(({ property }) => property) ?? [])
        : []),
    ]),
  ];
}

/** The subject's label, chosen with the same fallback the page heading uses. */
export function subjectPageTitle(page: SubjectPageData, locale: string): string {
  const read = subjectBody(page);
  return read ? subjectDisplayLabel(read.subject.labels, locale, originalLanguage(read.subject)) : '';
}

/** The same localized display label used by a rendered subject page. */
export function subjectDisplayLabel(labels: Record<string, string>, locale: string, original?: string): string {
  return pageText(labels, locale, original).text || m.subject_value_unlabelled({}, { locale: locale as never });
}

/** The subject's type CURIE, when its read succeeded. */
export function subjectPageType(page: SubjectPageData): string | undefined {
  return subjectBody(page)?.subject.type;
}

export function subjectPageRealm(page: SubjectPageData): string | undefined {
  return page.requestedRealm ?? (page.context?.population.kind === 'realm' ? page.context.population.id : undefined);
}

export function subjectPageJsonLd(
  page: SubjectPageData,
  locale: string,
  options: {
    origin?: string;
    typeLabel?: string;
    schemaOrgType?: string;
    ratings?: { figure: PublicFigure };
  } = {},
): string | undefined {
  const read = subjectBody(page);
  if (!read) return;
  const documents = documentRead(
    page.document as CompositionDocument,
    read.subject.id,
    Object.keys(read.subject.statements),
    page.context?.id,
  );
  const recipeOverlay =
    !page.account && page.catalogue?.state === 'released' && page.catalogue.type === read.subject.type
      ? recipePublicationReading(read.subject, page.catalogue.definitions, locale)
      : undefined;
  const origin = (options.origin ?? 'https://rezics.com').replace(/\/+$/, '');
  const subjectLabel = subjectDisplayLabel(read.subject.labels, locale, originalLanguage(read.subject));
  const path = keepSearch(subjectHref({ id: read.subject.id, label: subjectLabel }, locale).href);
  const href = contextHref(path, subjectPageRealm(page));
  const asset = isAssetProfile(read.subject.type);
  const assetDefinitions =
    asset &&
    !page.account &&
    !read.account &&
    !subjectPageRealm(page) &&
    (!page.context || read.subject.context === page.context.id)
      ? subjectCatalogueTagDefinitions(read.subject, page.catalogue)
      : undefined;
  const schemaOrgType = options.schemaOrgType ?? assetDefinitions?.types[read.subject.type]?.schemaOrgType;
  const graph = subjectJsonLd({
    subject: {
      ...read.subject,
      statements: Object.fromEntries(
        Object.entries(read.subject.statements).filter(([property, statements]) => {
          if (asset && assetSchemaFields.has(property)) return false;
          if (!statements.some((statement) => statement.property.data_type === 'document')) return true;
          if (documents?.properties.includes(property)) return true;
          return recipeOverlay?.fields.some((field) => field.property === property);
        }),
      ),
    },
    documents: read.documents,
    related: read.related,
    ...(read.summary === undefined ? {} : { summary: read.summary }),
    locale,
    ...(options.origin ? { origin: options.origin } : {}),
    ...(options.typeLabel ? { typeLabel: options.typeLabel } : {}),
    subjectLabel,
    ...(schemaOrgType ? { schemaOrgType } : {}),
    ...(options.ratings && page.context?.population.kind !== 'realm' ? { ratings: options.ratings } : {}),
    url: `${origin}${href}`,
  });
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  // These are inverse properties of visible SubjectLists, never a second lookup or a complete edition inventory.
  const inverse = new Map([
    ['schema:exampleOfWork', 'workExample'],
    ['schema:isPartOf', 'hasPart'],
  ]);
  const inverseItems = new Map<string, Map<string, ReturnType<typeof publicSubjectReference>>>();
  const components = new Map(platformRegistry.components.map((component) => [component.type, component]));
  const visit = (content: readonly unknown[]): void => {
    for (const node of content) {
      if (!isRecord(node) || !isRecord(node.props)) continue;
      const key = typeof node.props.id === 'string' ? plan.nodes[node.props.id] : undefined;
      const planned = key ? plan.reads[key] : undefined;
      const result = key ? page.reads[key] : undefined;
      if (node.type === 'SubjectList' && planned?.kind === 'links' && planned.id === read.subject.id) {
        const property = inverse.get(planned.property);
        if (property && result?.status === 200 && isRecord(result.body)) {
          const limit =
            node.props.paged === true
              ? Number.POSITIVE_INFINITY
              : typeof node.props.limit === 'number' && node.props.limit >= 1
                ? Math.min(node.props.limit, 12)
                : 12;
          const found = holderItems(result.body, limit, locale, 0);
          let items = found?.items ?? [];
          if (node.props.paged === true) {
            const pageItems = new Map<string, (typeof items)[number]>();
            for (const item of items) pageItems.set(item.statement ?? item.id, item);
            items = [...pageItems.values()];
          }
          const propertyItems = inverseItems.get(property) ?? new Map();
          for (const item of items) {
            if (item.gated || propertyItems.has(item.id)) continue;
            propertyItems.set(
              item.id,
              publicSubjectReference(item.id, item.label.text || undefined, item.type, locale, origin),
            );
          }
          if (propertyItems.size) inverseItems.set(property, propertyItems);
        }
      }
      for (const slot of components.get(String(node.type))?.slots ?? []) {
        const children = node.props[slot];
        if (Array.isArray(children)) visit(children);
      }
    }
  };
  visit(page.document.content);
  const [subjectNode] = graph['@graph'];
  if (assetDefinitions) addAssetMetadata(subjectNode, read.subject, read.related, assetDefinitions, locale, origin);
  for (const [property, references] of inverseItems) {
    const existing = Object.hasOwn(subjectNode, property)
      ? Array.isArray(subjectNode[property])
        ? subjectNode[property]
        : [subjectNode[property]!]
      : [];
    const seen = new Set(
      existing.flatMap((entry) => (isRecord(entry) && typeof entry['@id'] === 'string' ? [entry['@id']] : [])),
    );
    const values = [...existing];
    let added = false;
    for (const reference of references.values()) {
      const identity = reference['@id'];
      if (typeof identity === 'string' && seen.has(identity)) continue;
      if (typeof identity === 'string') seen.add(identity);
      values.push(reference);
      added = true;
    }
    if (added) subjectNode[property] = values;
  }
  return serializeJsonLd(graph);
}

export type { SubjectPageData } from './page-model';
