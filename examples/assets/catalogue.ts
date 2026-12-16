// A read-only agent can shortlist by metadata, inspect previews and check each exact version independently.
import { parseArgs } from 'node:util';
import { createKernelClient, type SubjectRead } from '@rezics/client';
import { catalogueDestinationUrl, catalogueWebUrl } from '@rezics/definitions/contract';
import { parseFilter, readNativeSpoilerLevel } from '../../packages/filter/src/filter.ts';
import { coverSrc } from '../../apps/web/src/media/cover-src.ts';
import { parseGalleryVideo } from '../../packages/ui/src/components/gallery-video.ts';

type Statement = SubjectRead['subject']['statements'][string][number];
type Cover = NonNullable<SubjectRead['summary']>['cover'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const option = { type: 'string' } as const;
const { values: options } = parseArgs({
  options: {
    api: option,
    language: option,
    scope: option,
    text: option,
    kind: option,
    format: option,
    license: option,
    checksum: option,
    condition: option,
    id: option,
    incoming: option,
    outgoing: option,
    cursor: option,
  },
});

function visible(statement: Statement) {
  return (
    (statement.rank === 'normal' || statement.rank === 'preferred') &&
    statement.qualifiers.every(
      ({ property, value }) =>
        property.id !== 'rezics:spoilerLevel' ||
        (value.type === 'value' && readNativeSpoilerLevel(value.content) === '0'),
    )
  );
}

function previews(media: string, variants: readonly { width: number; format: 'avif' | 'webp' }[]) {
  return variants.map(({ width, format }) => coverSrc(media, format, width));
}

function cover(image: Cover) {
  if (!image) return null;
  return { media: image.media, paths: previews(image.media, image.variants), credit: image.credit };
}

async function run() {
  const {
    api,
    language = 'en',
    text,
    kind,
    format,
    license,
    checksum,
    condition,
    id,
    incoming,
    outgoing,
    cursor,
    scope,
  } = options;
  const origin = catalogueWebUrl(api);
  if (!origin || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Use a bare HTTP(S) origin.');
  if (Object.values(options).some((value) => value !== undefined && !value.trim()))
    throw new Error('Remove blank options.');
  const client = createKernelClient(origin.origin);
  const fetch = {
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
    redirect: 'manual',
    credentials: 'omit',
  } as const;
  const page = { limit: 10, ...(cursor ? { cursor } : {}) };
  if (!id) {
    if (incoming || outgoing) throw new Error('Specify --id with a relation.');
    if (scope !== undefined && !['asset', 'package', 'element', 'file'].includes(scope))
      throw new Error('Choose --scope asset, package, element or file.');
    if ((scope === 'file' && (kind || license)) || (scope !== 'file' && checksum))
      throw new Error('Use --checksum with --scope file. Choose kind or license on the asset or package.');
    if (scope === 'element' && (format || license))
      throw new Error('Check format and license on a specific asset or package.');
    const [kindProperty, types] =
      scope === 'file'
        ? (['wdt:P4092', ['schema:MediaObject']] as const)
        : scope === 'package'
          ? (['rezics:packageKind', ['rezics:Package', 'rezics:PackageRelease']] as const)
          : scope === 'element'
            ? (['rezics:elementKind', ['rezics:GameElement']] as const)
            : (['rezics:assetKind', ['rezics:CreativeAsset', 'rezics:AssetVersion']] as const);
    const clauses = [
      [kindProperty, scope === 'file' ? checksum : kind],
      ['schema:encodingFormat', format],
      ['rezics:licenseName', license],
    ] as const;
    const type = { type: { in: [...types] } };
    const filters = clauses.flatMap(([property, value]) => (value ? [{ statement: { property, in: [value] } }] : []));
    const combined = condition ? [...filters, JSON.parse(condition)] : filters;
    const filter = parseFilter(combined.length ? { and: [type, ...combined] } : type);
    const result = await client.subjects.$search.post(
      {
        ...page,
        ...(text ? { text } : {}),
        languages: [language],
        filter,
        descriptions: true,
        properties:
          scope === 'file'
            ? [kindProperty, 'schema:encodingFormat', 'wdt:P3575']
            : scope === 'element'
              ? [kindProperty, 'rezics:elementOf']
              : clauses.map(([property]) => property),
        emptyRecovery: false,
      },
      { fetch },
    );
    const data = result.data;
    if (result.status !== 200 || !data || !('subjects' in data))
      throw new Error(`Search unavailable (${result.status}).`);
    return {
      asOf: data.as_of,
      freshness: data.freshness,
      next: data.next,
      subjects: data.subjects.map(({ id, type, labels, descriptions, summary, facts }) => ({
        id,
        type,
        labels,
        descriptions,
        facts,
        cover: cover(summary?.cover ?? null),
      })),
    };
  }

  if (!uuid.test(id) || text || kind || format || license || condition || scope || checksum)
    throw new Error('Use a Subject UUID without search filters.');
  const item = client.subjects({ id });
  if (outgoing) {
    if (incoming) throw new Error('Choose one direction per request.');
    const result = await item.relations.get({ query: { property: outgoing, language, ...page }, fetch });
    const data = result.data;
    if (result.status !== 200 || !data || !('relations' in data))
      throw new Error(`Relations unavailable (${result.status}).`);
    return {
      id,
      outgoing,
      freshness: data.freshness,
      next: data.next,
      targets: data.relations.flatMap(({ target, summary, statement }) =>
        summary && target === summary.id && statement.property.id === outgoing && visible(statement)
          ? [
              {
                id: target,
                type: summary.type,
                label: summary.label,
                statement: statement.id,
                qualifiers: statement.qualifiers,
                references: statement.references,
              },
            ]
          : [],
      ),
    };
  }
  if (incoming) {
    // Use exact inverse indexes. An asset with thousands of consumers still costs one page.
    const result = await item.links.get({ query: { property: incoming, language, ...page }, fetch });
    const data = result.data;
    if (result.status !== 200 || !data || !('links' in data)) throw new Error(`Links unavailable (${result.status}).`);
    return {
      id,
      incoming,
      freshness: data.freshness,
      partial: data.partial,
      next: data.next,
      sources: data.links.flatMap(({ subject, summary, assertion, property, statement }) =>
        property === incoming &&
        summary?.id === subject &&
        assertion &&
        assertion.id === statement &&
        assertion.property.id === property &&
        visible(assertion)
          ? [
              {
                id: subject,
                type: summary.type,
                label: summary.label,
                statement,
                qualifiers: assertion.qualifiers,
                references: assertion.references,
              },
            ]
          : [],
      ),
    };
  }

  if (cursor) throw new Error('Use --cursor with a search or relation page.');
  const result = await item.get({ query: { language }, fetch });
  const data = result.data;
  if (result.status !== 200 || !data || !('subject' in data) || data.subject.id !== id)
    throw new Error(`Subject unavailable (${result.status}).`);
  const { subject, summary, related } = data;
  const selected = Object.values(subject.statements).flat().filter(visible);
  const facts = selected.flatMap(({ id, property, rank, value, qualifiers, references }) => {
    if (property.data_type === 'media') return [];
    const content = value.type === 'value' ? value.content : undefined;
    if (property.data_type === 'url' && value.type === 'value') {
      const url = ['schema:license', 'schema:acquireLicensePage', 'schema:contentUrl'].includes(property.id)
        ? catalogueDestinationUrl(content)
        : catalogueWebUrl(content);
      if (!url || (property.id === 'rezics:galleryVideo' && !parseGalleryVideo(url))) return [];
    }
    const target = property.data_type === 'wikibase-item' && typeof content === 'string' ? related[content] : undefined;
    if (property.data_type === 'wikibase-item' && value.type === 'value' && !target) return [];
    return [
      {
        id,
        property: property.id,
        rank,
        value,
        qualifiers,
        references,
        ...(target ? { target: { labels: target.labels, type: target.type, redirect: target.redirect } } : {}),
      },
    ];
  });

  // A statement naming a media UUID alone provides no usable preview. Resolve only a small explicit selection.
  const gallery = new Map<string, Statement>();
  for (const row of selected) {
    if (row.property.id !== 'rezics:galleryImage' || row.property.data_type !== 'media' || row.value.type !== 'value')
      continue;
    const media = row.value.content;
    if (typeof media === 'string' && uuid.test(media) && !gallery.has(media)) gallery.set(media, row);
  }
  const ids = [...gallery.keys()].slice(0, 8);
  const images = ids.length
    ? await client.media.presentations.post({ ids }, { fetch }).catch(() => undefined)
    : undefined;
  const previewsAvailable = images?.status === 200 ? (images.data?.images ?? []) : [];
  return {
    id,
    type: subject.type,
    labels: subject.labels,
    descriptions: subject.descriptions,
    revision: subject.revision,
    release: subject.release,
    sources: subject.sourceRecords,
    facts,
    cover: cover(summary?.cover ?? null),
    galleryStatus: !ids.length
      ? 'none'
      : images?.status !== 200
        ? 'unavailable'
        : previewsAvailable.length < gallery.size
          ? 'partial'
          : 'read',
    gallery: previewsAvailable.flatMap(({ id, variants, credit }) => {
      if (!ids.includes(id)) return [];
      const row = gallery.get(id);
      return [{ media: id, paths: previews(id, variants), credit, statement: row?.id, qualifiers: row?.qualifiers }];
    }),
  };
}

console.log(JSON.stringify(await run(), null, 2));
