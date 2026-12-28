import { catalogueDestinationUrl } from '@rezics/definitions/contract';
import {
  catalogueFileSources,
  type CatalogueFileLocation,
  type CatalogueFileStatement,
} from '@rezics/distribution/catalogue-files';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ArrowUpRight } from 'lucide-react';
import { useCallback, useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { searchFilterWithScope } from '../../search/advanced-scope';
import { discoverySearchHref } from '../../search/search-params';
import { defaultReader, type Reader } from '../../subject/reader';
import { OverviewSection } from '../pages/overview-section';
import { linkClass, linkColor, pageText, type Subject } from '../pages/shared';
import { publicPublicationStatements, type PublicationDefinitions } from '../pages/publication-statements';
import { FileDigestValue } from './file-digest-value';
import { LocalFileDigest } from './local-file-picker';

type Props = {
  subject: Subject;
  definitions: PublicationDefinitions | undefined;
  locale: string;
  reader?: Reader | undefined;
  realm?: string | undefined;
  viewer?: string | null | undefined;
};

const fileType = 'schema:MediaObject';
const property = 'schema:contentUrl';

function sources({ subject, definitions, locale, reader = defaultReader }: Props) {
  const type = definitions?.types[subject.type];
  const statements: CatalogueFileStatement[] = [];
  if (type && definitions && type.properties.includes(property)) {
    for (const id of [property, 'schema:encodingFormat', 'wdt:P3575', 'wdt:P4092']) {
      const slot = definitions.properties[id];
      if (!type.properties.includes(id) || !slot) continue;
      const current = new Set(
        (subject.statements[id] ?? []).filter((row) => row.rezics?.release === subject.release).map((row) => row.id),
      );
      for (const row of publicPublicationStatements(subject, id, reader, locale)) {
        if (!current.has(row.id) || row.property.id !== id || row.property.data_type !== slot.datatype) continue;
        if (
          row.qualifiers.some(
            (part) =>
              ['schema:sha256', 'wdt:P3575', 'schema:encodingFormat', 'rezics:hashAlgorithm'].includes(
                part.property.id,
              ) &&
              (!slot.qualifiers?.includes(part.property.id) ||
                definitions.properties[part.property.id]?.datatype !== part.property.data_type),
          )
        )
          continue;
        statements.push(row);
      }
    }
  }
  const locations = catalogueFileSources(subject.type, statements);
  // Ordinary Catalogue links may lead to publisher pages. Never treat these as verified artifact endpoints.
  const seen = new Set(locations.map((item) => item.statement));
  const links = statements.flatMap((row) => {
    if (row.property.id !== property || seen.has(row.id) || row.value.type !== 'value') return [];
    const url = catalogueDestinationUrl(row.value.content);
    return url ? [url.href] : [];
  });
  return { locations, links: [...new Set(links)] };
}

/** Only complete, byte-identical claims can share a comparison. All locations stay visible. */
function separateFiles(locations: CatalogueFileLocation[]) {
  const groups = new Map<string, CatalogueFileLocation[]>();
  for (const [index, location] of locations.entries()) {
    const key = location.status === 'complete' ? location.sha256 + '/' + location.size : String(index);
    const group = groups.get(key) ?? [];
    group.push(location);
    groups.set(key, group);
  }
  return groups;
}

function linkedAssets({ subject, definitions, realm, locale }: Props) {
  if (subject.type !== fileType || !definitions?.types[fileType]) return;
  const id = 'rezics:hasFile';
  const slot = definitions.properties[id];
  if (!slot?.relation?.inverseLabels || !slot.targets?.includes(fileType)) return;
  const types = ['rezics:CreativeAsset', 'rezics:AssetVersion', 'rezics:Package', 'rezics:PackageRelease'].filter(
    (type) => definitions.types[type]?.facets?.includes(id),
  );
  if (!types.length) return;
  const label = pageText(slot.relation.inverseLabels, locale);
  const href = discoverySearchHref(locale, {
    query: '',
    type: undefined,
    cursor: undefined,
    sort: undefined,
    filter: realm ? searchFilterWithScope(undefined, { kind: 'realm', id: realm }) : undefined,
    facets: { type: types, [id]: [subject.id] },
  });
  return label.text ? (
    <a className={linkClass + ' ' + linkColor + ' hover:underline'} lang={label.lang ?? undefined} href={href}>
      {label.text}
    </a>
  ) : undefined;
}

function SourceLink({ location }: { location: CatalogueFileLocation }) {
  const { source, formats } = location;
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <a
        className={
          'inline-flex min-w-0 max-w-full items-baseline gap-1 font-medium hover:underline ' +
          linkClass +
          ' ' +
          linkColor
        }
        href={source.url}
        target="_blank"
        rel="noopener noreferrer external nofollow"
      >
        <bdi dir="ltr" className="min-w-0 wrap-anywhere">
          {source.kind === 'github-release'
            ? 'GitHub · ' + source.owner + '/' + source.repo + ' · ' + source.tag + ' · ' + source.file
            : source.url}
        </bdi>
        <ArrowUpRight aria-hidden className="size-4 shrink-0 self-center" />
      </a>
      {formats && (
        <p className="wrap-anywhere text-muted-foreground">
          <bdi>{formats.join(' · ')}</bdi>
        </p>
      )}
    </div>
  );
}

function FileMeasurements({
  file,
  locale,
  peers,
}: {
  file: CatalogueFileLocation;
  locale: string;
  peers: readonly string[];
}) {
  const o = { locale: locale as never };
  const [open, setOpen] = useState(false);
  const sync = useCallback((node: HTMLDetailsElement | null) => {
    if (node) setOpen(node.open);
  }, []);
  return (
    <>
      {file.status !== 'ambiguous' && (file.sha256 || file.size !== undefined) && (
        <FileDigestValue
          locale={locale}
          full={open}
          peers={peers}
          {...(file.sha256 ? { sha256: file.sha256 } : {})}
          {...(file.size !== undefined ? { size: file.size } : {})}
        />
      )}
      {file.status === 'complete' ? (
        <NativeDisclosure
          ref={sync}
          onToggle={(event) => sync(event.currentTarget)}
          label={m.file_source_compare({}, o)}
        >
          {open && (
            <LocalFileDigest locale={locale}>
              {(digest) => {
                const same = digest.sha256 === file.sha256 && digest.size === file.size;
                return (
                  <div className="min-w-0 space-y-2">
                    <p role="status" className="font-medium">
                      {same ? m.file_source_match({}, o) : m.file_source_mismatch({}, o)}
                    </p>
                    {!same && <FileDigestValue locale={locale} {...digest} />}
                  </div>
                );
              }}
            </LocalFileDigest>
          )}
        </NativeDisclosure>
      ) : (
        <p className="text-sm text-muted-foreground">
          {file.status === 'partial' ? m.file_source_partial({}, o) : m.file_source_ambiguous({}, o)}
        </p>
      )}
    </>
  );
}

export function CatalogueFileSources(props: Props) {
  const heading = useId();
  const { subject, locale, reader, realm, viewer } = props;
  const o = { locale: locale as never };
  const { locations, links } = sources(props);
  const reverse = linkedAssets(props);
  if (!locations.length && !links.length) return reverse ? <nav className="min-w-0">{reverse}</nav> : null;
  const files = separateFiles(locations);
  const checksums = [...files.values()].flatMap(([file]) => (file?.sha256 ? [file.sha256] : []));
  const visit = JSON.stringify([
    subject.id,
    subject.revision,
    subject.release,
    subject.context,
    viewer,
    realm,
    locale,
    reader?.spoilerLevel,
    reader?.suitability,
  ]);
  return (
    <OverviewSection headingId={heading} title={m.file_source_title({}, o)} action={reverse} data-slot="file-sources">
      <p className="text-sm text-muted-foreground">{m.file_source_notice({}, o)}</p>
      <ul className="min-w-0 divide-y border-y" key={visit}>
        {[...files].map(([key, group]) => {
          const first = group[0]!;
          return (
            <li className="min-w-0 space-y-2 py-3" key={key}>
              {group.length > 1 && <p className="text-sm font-medium">{m.file_source_alternatives({}, o)}</p>}
              {group.map((location, index) => (
                <SourceLink location={location} key={location.statement ?? index} />
              ))}
              <FileMeasurements locale={locale} file={first} peers={checksums} />
            </li>
          );
        })}
        {links.map((url) => (
          <li key={url} className="min-w-0 py-3 text-sm">
            <a
              className={linkClass + ' ' + linkColor + ' hover:underline wrap-anywhere'}
              href={url}
              target="_blank"
              rel="noopener noreferrer external nofollow"
            >
              <bdi dir="ltr">{url}</bdi>
            </a>
          </li>
        ))}
      </ul>
    </OverviewSection>
  );
}
