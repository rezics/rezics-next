import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import { catalogueFileSources } from '@rezics/distribution/catalogue-files';
import { galleryVideoAddresses } from '@rezics/ui/gallery';
import { assetTechnicalFields } from './asset-technical';
import { defaultReader, type Reader } from '../../subject/reader';
import { projectSubjectGallery } from '../catalogue/subject-gallery/model';
import { publicSubjectReference, type subjectJsonLd } from './jsonld';
import { fieldLabel, pageText, webUrl, type Related, type Stmt, type Subject } from './shared';
import { publicPublicationStatements, type PublicationDefinitions } from './subject-metadata';
import { typeExtends } from './type-inheritance';

export function isAssetProfile(type: string) {
  return [
    'rezics:CreativeAsset',
    'rezics:AssetVersion',
    'rezics:Package',
    'rezics:PackageRelease',
    'rezics:GameElement',
  ].includes(type);
}

const kinds = ['rezics:assetKind', 'rezics:packageKind', 'rezics:elementKind'];
const facts = [...kinds, 'rezics:versionLabel', 'schema:encodingFormat', 'rezics:licenseName'];
const destinations = ['schema:license', 'schema:acquireLicensePage', 'schema:contentUrl', 'schema:url'];
export const assetSchemaFields = new Set([...destinations, 'schema:encodingFormat', 'schema:isBasedOn']);
const connections = [
  'schema:author',
  'schema:contributor',
  'rezics:versionOfAsset',
  'rezics:releaseOfPackage',
  'rezics:elementOf',
  'rezics:elementCharacter',
  'rezics:partOfElement',
  'rezics:elementVariantOf',
  'rezics:usesElement',
  'rezics:packagesWork',
  'rezics:assetUsedIn',
  'rezics:depicts',
  'rezics:realizes',
  'rezics:usesAsset',
  'rezics:usesRig',
  'rezics:usesTexture',
  'rezics:usesMaterial',
  'rezics:usesShader',
  'rezics:animatedBy',
  'rezics:replacesAsset',
  'rezics:variantOf',
  'schema:isBasedOn',
  'rezics:includesAsset',
  'rezics:includesPackage',
  'rezics:hasFile',
  'rezics:requires',
  'rezics:compatibleWith',
  'rezics:recommends',
  'rezics:suggests',
  'rezics:conflictsWith',
  'rezics:provides',
  'rezics:replacesPackage',
];

export type AssetField = {
  property: string;
  label: ReturnType<typeof pageText>;
  group: 'fact' | 'destination' | 'connection';
  kind: boolean;
  rows: { statement: Stmt; content: string; qualifiers: string[] }[];
};

/** Project the current identity only. A link, preview or parent cannot supply permission. */
export function assetFields(
  subject: Subject,
  related: Related,
  definitions: PublicationDefinitions,
  locale: string,
  reader: Reader,
): AssetField[] {
  const type = definitions.types[subject.type];
  if (!type || !isAssetProfile(subject.type)) return [];
  return [...facts, ...destinations, ...connections].flatMap((property): AssetField[] => {
    const slot = definitions.properties[property];
    if (!slot || !type.properties.includes(property)) return [];
    const group = facts.includes(property) ? 'fact' : destinations.includes(property) ? 'destination' : 'connection';
    const datatype = group === 'fact' ? 'string' : group === 'destination' ? 'url' : 'wikibase-item';
    if (slot.datatype !== datatype || (group === 'connection' && !slot.relation)) return [];
    const rows = publicPublicationStatements(subject, property, reader, locale).flatMap((statement) => {
      const content = statement.value.type === 'value' ? statement.value.content : undefined;
      if (
        statement.property.id !== property ||
        statement.property.data_type !== datatype ||
        typeof content !== 'string' ||
        !content.trim()
      )
        return [];
      if (group === 'destination' && !(property === 'schema:url' ? webUrl(content) : catalogueDestinationUrl(content)))
        return [];
      if (
        (property === 'schema:license' || property === 'rezics:licenseName') &&
        !statement.references.some(({ parts }) =>
          parts.some(
            (part) =>
              part.property.id === 'schema:url' &&
              part.property.data_type === 'url' &&
              part.value.type === 'value' &&
              typeof part.value.content === 'string' &&
              webUrl(part.value.content),
          ),
        )
      )
        return [];
      if (group === 'connection') {
        const target = Object.hasOwn(related, content) ? related[content] : undefined;
        const targetType = target?.type;
        if (
          !targetType ||
          !pageText(target?.labels, locale).text ||
          !slot.targets?.some((base) => target?.types?.includes(base) || typeExtends(definitions, targetType, base))
        )
          return [];
      }
      const qualifiers: string[] = [];
      for (const part of statement.qualifiers) {
        const id = part.property.id;
        if (id !== 'rezics:versionConstraint' && id !== 'schema:encodingFormat') continue;
        if (
          !slot.qualifiers.includes(id) ||
          definitions.properties[id]?.datatype !== 'string' ||
          part.property.data_type !== 'string' ||
          part.value.type !== 'value' ||
          typeof part.value.content !== 'string' ||
          !part.value.content.trim() ||
          (id === 'rezics:versionConstraint' && qualifiers.length)
        )
          return [];
        qualifiers.push(part.value.content);
      }
      return [{ statement, content, qualifiers }];
    });
    const label = fieldLabel(pageText(slot.labels, locale), locale);
    return label.text && rows.length ? [{ property, label, group, kind: kinds.includes(property), rows }] : [];
  });
}

/** Public metadata mirrors the overview. Only the existing public card can supply an image URL. */
export function addAssetMetadata(
  node: ReturnType<typeof subjectJsonLd>['@graph'][0],
  subject: Subject,
  related: Related,
  definitions: PublicationDefinitions,
  locale: string,
  origin: string,
) {
  const type = definitions.types[subject.type];
  if (!type) return;
  node.additionalType = type.iri;
  const technical = assetTechnicalFields(subject, definitions, locale).flatMap(({ iri, label, rows }) =>
    rows.map((row) => ({
      '@type': 'PropertyValue',
      propertyID: iri,
      name: label.text,
      value: row.bounded ? row.text : (row.amount ?? row.text),
      ...(!row.bounded && row.unitText ? { unitText: row.unitText } : {}),
    })),
  );
  if (technical.length) node.additionalProperty = technical;
  for (const field of assetFields(subject, related, definitions, locale, defaultReader)) {
    // The common page projection already supplies the canonical URL and credits.
    if (['schema:url', 'schema:author', 'schema:contributor'].includes(field.property)) continue;
    const slot = definitions.properties[field.property]!;
    const key = field.property.startsWith('schema:') ? field.property.slice(7) : slot.iri;
    if (field.property === 'schema:contentUrl') {
      const current = new Set(
        (subject.statements[field.property] ?? [])
          .filter((row) => row.rezics?.release === subject.release)
          .map((row) => row.id),
      );
      const rows = field.rows.filter((row) => current.has(row.statement.id));
      const files = new Map(
        catalogueFileSources(
          subject.type,
          rows.map((row) => row.statement),
        ).map((file) => [file.statement, file]),
      );
      if (!rows.length) continue;
      node.encoding = rows.map(({ content, qualifiers, statement }) => {
        const file = files.get(statement.id);
        return {
          '@type': 'MediaObject',
          contentUrl: content,
          ...(file?.sha256 && slot.qualifiers.includes('schema:sha256') ? { sha256: file.sha256 } : {}),
          ...(file?.size && slot.qualifiers.includes('wdt:P3575') ? { contentSize: String(file.size) + ' B' } : {}),
          ...(qualifiers.length ? { encodingFormat: qualifiers } : {}),
        };
      });
      continue;
    }
    const values = [];
    for (const { content, statement } of field.rows) {
      if (field.group !== 'connection') {
        values.push(content);
        continue;
      }
      // Never turn a version-limited assertion into an unrestricted relation.
      if (statement.qualifiers.some((part) => part.property.id === 'rezics:versionConstraint')) continue;
      const target = related[content]!;
      values.push(
        publicSubjectReference(
          target.redirect ?? content,
          pageText(target.labels, locale).text,
          target.type,
          locale,
          origin,
        ),
      );
    }
    if (values.length) node[key] = values.length === 1 ? values[0]! : values;
  }
  const videos = projectSubjectGallery({ subject, definitions, locale, reader: defaultReader }).flatMap((entry) => {
    if (entry.kind !== 'video') return [];
    const url = entry.source.provider === 'external' ? entry.source.href : galleryVideoAddresses(entry.source)?.watch;
    return url
      ? [
          {
            '@type': 'VideoObject',
            url,
            ...(entry.title ? { name: entry.title } : {}),
            ...(entry.credit ? { creditText: entry.credit } : {}),
          },
        ]
      : [];
  });
  if (videos.length) node.video = videos;
}
