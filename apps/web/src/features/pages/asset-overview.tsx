import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { CatalogueAudio } from '../../music/catalogue';
import { SubjectShopEntry } from '../../economy/subject-shop-entry';
import { m } from '../../paraglide/messages.js';
import { searchFilterWithScope } from '../../search/advanced-scope';
import { discoverySearchHref } from '../../search/search-params';
import type { Reader } from '../../subject/reader';
import { gameTypes } from '../catalogue/contract/media-types';
import { dividedSheet } from '../catalogue/divided-sheet';
import { assetCodeLabel } from '../catalogue/asset-codes';
import { assetGalleryPreview } from '../catalogue/subject-gallery/reading';
import { suggestedTool } from '../asset-tools/selection';
import { AssetToolEntry } from '../asset-tools/entry';
import { CatalogueFileSources } from '../catalogue/catalogue-file-sources';
import { AssetVersionComparison } from './asset-version-comparison';
import { modelReference, spriteReference } from './asset-inspection';
import { PackagePlan } from './package-plan';
import { assetTechnicalFields, measurementFilter, previewSettings, type TechnicalField } from './asset-technical';
import { assetFields, type AssetField } from './asset-publication';
import { FactRow, FactRows, FactValue } from './fact-rows';
import { OverviewSection } from './overview-section';
import { PackageDependencies } from './package-dependencies';
import { CandidateValue } from './scalar-value';
import { linkClass, linkColor, pageText, type PageLink, type Related, type Subject } from './shared';
import type { PublicationDefinitions } from './subject-metadata';
import { typeExtends } from '@rezics/definitions/contract';

type Identity = {
  subject: Subject;
  definitions: PublicationDefinitions | undefined;
  locale: string;
  realm: string | undefined;
};
const action =
  'inline-flex min-h-9 min-w-0 max-w-full items-center text-sm font-medium text-primary underline-offset-4 hover:underline wrap-anywhere';
const inverse = {
  asset: ['rezics:versionOfAsset', 'rezics:variantOf', 'rezics:includesAsset', 'rezics:usesAsset'],
  package: [
    'rezics:releaseOfPackage',
    'rezics:includesPackage',
    'rezics:requires',
    'rezics:recommends',
    'rezics:suggests',
    'rezics:conflictsWith',
    'rezics:provides',
    'rezics:replacesPackage',
  ],
  element: [
    'rezics:realizes',
    'rezics:depicts',
    'rezics:partOfElement',
    'rezics:elementVariantOf',
    'rezics:usesElement',
  ],
  game: ['rezics:assetUsedIn', 'rezics:elementOf', 'rezics:packagesWork'],
  character: ['rezics:depicts', 'rezics:elementCharacter'],
};

function facetHref(locale: string, realm: string | undefined, property: string, value: string, type?: string) {
  return discoverySearchHref(locale, {
    query: '',
    type,
    filter: realm ? searchFilterWithScope(undefined, { kind: 'realm', id: realm }) : undefined,
    sort: undefined,
    cursor: undefined,
    facets: { [property]: [value] },
  });
}

/** These are Search entrances. An inverse property makes no claim that any result exists. */
export function AssetDiscovery({
  subject,
  definitions,
  locale,
  realm,
  assetKind,
  viewer,
}: Identity & { assetKind?: string | undefined; viewer?: string | null | undefined }) {
  if (!definitions?.types[subject.type]) return null;
  const { type } = subject;
  const usedBy = new Map([
    ['rig', 'rezics:usesRig'],
    ['texture', 'rezics:usesTexture'],
    ['material', 'rezics:usesMaterial'],
    ['animation', 'rezics:animatedBy'],
    ['shader', 'rezics:usesShader'],
  ]).get(assetKind ?? '');
  const properties =
    type === 'rezics:CreativeAsset' || type === 'rezics:AssetVersion'
      ? [...inverse.asset, ...(usedBy ? [usedBy] : []), 'rezics:replacesAsset']
      : type === 'rezics:Package' || type === 'rezics:PackageRelease'
        ? inverse.package
        : type === 'rezics:GameElement'
          ? inverse.element
          : type === 'wd:Q95074'
            ? inverse.character
            : gameTypes.some((id) => id === type)
              ? inverse.game
              : [];
  const links = properties.flatMap((property) => {
    const slot = definitions.properties[property];
    if (
      !slot?.relation?.inverseLabels ||
      !slot.targets?.some((base) => typeExtends(definitions, type, base)) ||
      !Object.values(definitions.types).some((owner) => owner.facets?.includes(property))
    )
      return [];
    const label = pageText(slot.relation.inverseLabels, locale);
    return label.text
      ? [
          <a key={property} lang={label.lang} className={action} href={facetHref(locale, realm, property, subject.id)}>
            {label.text}
          </a>,
        ]
      : [];
  });
  const shop =
    viewer &&
    !realm &&
    ['rezics:CreativeAsset', 'rezics:AssetVersion', 'rezics:Package', 'rezics:PackageRelease'].includes(type) ? (
      <SubjectShopEntry viewer={viewer} subjectId={subject.id} className={action} />
    ) : null;
  const label = m.subject_asset_explore({}, { locale: locale as never });
  return links.length ? (
    <div className="min-w-0 space-y-2">
      <details className="min-w-0 text-sm">
        <NativeDisclosureSummary className="py-2 font-medium">{label}</NativeDisclosureSummary>
        <nav data-slot="asset-discovery" aria-label={label} className="flex min-w-0 flex-wrap gap-x-5 gap-y-1">
          {links}
        </nav>
      </details>
      {shop}
    </div>
  ) : (
    shop
  );
}

type Reading = Identity & {
  related: Related;
  reader: Reader;
  link: PageLink;
  viewer: string | null | undefined;
  readerPreferencesPending: boolean;
};

function kindLabel({ subject, definitions, locale, realm }: Reading, property: string, content: string) {
  const label = assetCodeLabel(content, locale);
  return definitions?.types[subject.type]?.facets?.includes(property) ? (
    <a
      className={linkClass + ' ' + linkColor + ' hover:underline'}
      href={facetHref(locale, realm, property, content, subject.type)}
    >
      {label}
    </a>
  ) : (
    label
  );
}

function AssetRows(reading: Reading & { fields: AssetField[]; inspector?: boolean }) {
  const { fields, related, locale, link } = reading;
  return (
    <FactRows>
      {fields.map(({ property, rows, kind, label, group }) => (
        <FactRow
          key={property}
          data-property={property}
          label={label.text}
          labelLang={label.lang}
          className={
            reading.inspector
              ? 'grid-cols-2 sm:grid-cols-2 gap-x-2 py-2 [&_dd]:col-start-2 [&_dd]:text-end [&_dt]:font-normal [&_dt]:text-muted-foreground'
              : undefined
          }
        >
          {(reading.inspector ? rows : rows.slice(0, 3)).map(({ statement, content, qualifiers }) => (
            <FactValue
              key={statement.id}
              className={
                group === 'destination' ? '[&_a]:text-destination [&_a]:underline [&_a]:underline-offset-4' : undefined
              }
            >
              {kind ? (
                kindLabel(reading, property, content)
              ) : (
                <CandidateValue snak={statement} related={related} locale={locale} link={link} />
              )}
              {qualifiers.length > 0 && <bdi className="ms-2 text-muted-foreground">{qualifiers.join(' · ')}</bdi>}
            </FactValue>
          ))}
        </FactRow>
      ))}
    </FactRows>
  );
}

function TechnicalDetails({
  sprite,
  fields,
  locale,
  realm,
}: {
  sprite: boolean;
  fields: TechnicalField[];
  locale: string;
  realm: string | undefined;
}) {
  const cells =
    sprite &&
    dividedSheet((property, unit) => {
      const rows = fields.find((entry) => entry.property === property)?.rows;
      const row = rows?.length === 1 ? rows[0] : undefined;
      return row?.unit === unit && !row.bounded ? row.amount : undefined;
    });
  return (
    <OverviewSection headingId="asset-technical" title={m.asset_reported_details({}, { locale: locale as never })}>
      {cells && (
        <p className="mb-2 text-sm text-muted-foreground">
          {m.asset_search_cell({ width: cells.cellWidth, height: cells.cellHeight }, { locale: locale as never })}
        </p>
      )}
      <FactRows>
        {fields.map(({ label, property, rows, faceted }) => (
          <FactRow key={property} label={label.text} labelLang={label.lang} data-property={property}>
            {rows.map((row) => {
              const condition = faceted && measurementFilter(property, row);
              const href = condition
                ? discoverySearchHref(locale, {
                    query: '',
                    type: undefined,
                    sort: undefined,
                    cursor: undefined,
                    filter: realm ? searchFilterWithScope(undefined, { kind: 'realm', id: realm }) : undefined,
                    ...condition,
                    facets: { ...condition.facets, type: ['rezics:CreativeAsset', 'rezics:AssetVersion'] },
                  })
                : undefined;
              return (
                <FactValue key={row.statement}>
                  {href ? (
                    <a className={linkClass + ' ' + linkColor + ' hover:underline'} href={href}>
                      <bdi>{row.text}</bdi>
                    </a>
                  ) : (
                    <bdi>{row.text}</bdi>
                  )}
                </FactValue>
              );
            })}
          </FactRow>
        ))}
      </FactRows>
    </OverviewSection>
  );
}

type AssetReading = Reading & {
  definitions: PublicationDefinitions;
  fields: AssetField[];
  technical: TechnicalField[];
  components: AssetField[];
  reuse: boolean;
  inspect: 'asset' | 'components' | undefined;
};

export function projectAsset(props: Reading): AssetReading | undefined {
  const { subject, definitions, related, locale, reader } = props;
  if (!definitions?.types[subject.type]) return;
  const fields = assetFields(subject, related, definitions, locale, reader);
  const components = fields.filter(
    ({ property }) =>
      property === 'rezics:includesAsset' ||
      (subject.type === 'rezics:CreativeAsset' && property === 'rezics:usesAsset'),
  );

  return {
    ...props,
    definitions,
    fields,
    technical: assetTechnicalFields(subject, definitions, locale, reader),
    components,
    reuse: fields.some(({ property }) =>
      [
        'rezics:hasFile',
        'schema:contentUrl',
        'rezics:licenseName',
        'schema:license',
        'schema:acquireLicensePage',
      ].includes(property),
    ),
    inspect:
      subject.type === 'rezics:CreativeAsset' || subject.type === 'rezics:AssetVersion'
        ? 'asset'
        : components.length
          ? 'components'
          : undefined,
  };
}

function AssetLinks({ field, reading }: { field: AssetField; reading: Reading }) {
  const { locale, related, link } = reading;
  const { property, rows } = field;
  const label =
    property === 'rezics:hasFile'
      ? { text: m.asset_linked_files({}, { locale: locale as never }), lang: locale }
      : field.label;
  const component = ({ statement, qualifiers }: AssetField['rows'][number]) => (
    <div
      key={statement.id}
      className="relative flex min-w-0 flex-wrap items-center gap-x-1 font-medium [&_a]:after:absolute [&_a]:after:inset-0 [&_a]:inline-block [&_a]:min-h-11 [&_a]:content-center [&_a]:text-destination [&_a]:hover:underline"
    >
      <CandidateValue snak={statement} related={related} locale={locale} link={link} />
      {!!qualifiers.length && <bdi>{qualifiers.join(' · ')}</bdi>}
      {rows.length === 1 && (
        <ArrowRight aria-hidden className="pointer-events-none size-4 text-destination rtl:rotate-180" />
      )}
    </div>
  );
  return (
    <div
      data-property={property}
      className="flex min-w-0 text-sm flex-wrap items-center gap-x-4 border-t pt-2 wrap-anywhere"
    >
      <span className="text-muted-foreground" lang={label.lang}>
        {label.text}
      </span>
      {rows.slice(0, 3).map(component)}
      {rows.length > 3 && (
        <details className="min-w-0 w-full">
          <NativeDisclosureSummary className="py-3">
            {m.disclosure_show_more({}, { locale: locale as never })}
          </NativeDisclosureSummary>
          {rows.slice(3).map(component)}
        </details>
      )}
    </div>
  );
}

// Only the first supported visible format matters. VFX never needs the format list.
function* previewFormats(fields: AssetField[]) {
  const formats = fields.find((field) => field.property === 'schema:encodingFormat');
  if (formats) for (const row of formats.rows) yield row.content;
}

function localPreview(reading: AssetReading, kind: string | undefined) {
  const tool = suggestedTool(kind, previewFormats(reading.fields));
  if (!tool) return null;
  const { subject, locale, technical, viewer } = reading;
  const settings = previewSettings(technical);
  const reference =
    tool === 'model' ? modelReference(reading) : tool === 'image' ? spriteReference(reading) : undefined;
  return (
    <AssetToolEntry
      key={JSON.stringify([
        subject.id,
        subject.revision,
        subject.context,
        subject.release,
        reading.realm,
        viewer,
        locale,
        tool,
        settings,
        reference,
      ])}
      locale={locale}
      tool={tool}
      settings={settings}
      reference={reference}
    />
  );
}

function inspectorField(field: AssetField) {
  return field.group === 'fact' || field.property === 'rezics:compatibleWith';
}

export function assetDetail(
  reading: AssetReading | undefined,
  galleryHref: string | undefined,
  showOverview: () => void,
) {
  if (!reading) return { media: null, inspector: null, preview: null };
  const { fields, locale } = reading;
  const options = { locale: locale as never };
  const licenceName = fields.some(({ property }) => property === 'rezics:licenseName');
  const licence = licenceName || fields.some(({ property }) => property === 'schema:license');
  const kind = fields.find((field) => field.property === 'rezics:assetKind')?.rows[0]?.content;
  const facts = fields.filter(
    (field) => inspectorField(field) || (!licenceName && field.property === 'schema:license'),
  );
  return {
    preview: !reading.readerPreferencesPending && reading.inspect === 'asset' && localPreview(reading, kind),
    media: assetGalleryPreview({ ...reading, galleryHref }, (href, gallery) => (
      <div className="min-w-0 space-y-2">
        {gallery}
        {href && (
          <a className={action} href={href}>
            {m.subject_gallery({}, options)}
            <ArrowRight aria-hidden className="ms-1 size-4 rtl:rotate-180" />
          </a>
        )}
      </div>
    )),
    inspector: (
      <div className="min-w-0 space-y-3 text-sm">
        {facts.length > 0 && <AssetRows {...reading} fields={facts} inspector />}
        {!licence && <p className="text-muted-foreground">{m.asset_licence_missing({}, options)}</p>}
        <AssetLead reading={reading} showOverview={showOverview} inspected />
      </div>
    ),
  };
}

export function AssetLead({
  reading,
  showOverview,
  inspected,
}: {
  reading: AssetReading;
  showOverview?: () => void;
  inspected?: boolean;
}) {
  const { locale, fields, reader, components } = reading;
  const asset = reading.inspect === 'asset';
  if (!reading.inspect && !inspected) return null;
  const options = { locale: locale as never };
  const kind = asset ? fields.find((field) => field.kind)?.rows[0]?.content : undefined;
  const facts = fields.filter((field) => field.group === 'fact');
  const licence = fields.find(
    (field) => field.property === 'schema:license' || field.property === 'rezics:licenseName',
  );
  return (
    <div data-slot="asset-lead" className="min-w-0 space-y-2 text-sm lg:pb-2">
      {asset &&
        !inspected &&
        !reading.readerPreferencesPending &&
        kind === 'audio' &&
        reading.subject.type === 'rezics:AssetVersion' && <CatalogueAudio versionId={reading.subject.id} />}
      {!inspected && (facts.length > 0 || asset) && (
        <div className="min-w-0 font-medium wrap-anywhere">
          {facts.map(({ property, rows, kind, label }, index) => (
            <span key={property}>
              {index > 0 && ' · '}
              {property === 'rezics:versionLabel' && <span lang={label.lang}>{label.text} </span>}
              {rows.slice(0, 3).map(({ content, statement }, i) => (
                <bdi key={statement.id}>
                  {i > 0 && ', '}
                  {kind ? kindLabel(reading, property, content) : content}
                </bdi>
              ))}
            </span>
          ))}
          {licence?.property === 'schema:license' && (
            <span lang={licence.label.lang}>
              {facts.length > 0 && ' · '}
              {licence.label.text}
            </span>
          )}
          {asset && !licence && (
            <span className="text-muted-foreground">
              {facts.length > 0 && ' · '}
              {m.asset_licence_missing({}, options)}
            </span>
          )}
        </div>
      )}
      {(reading.reuse || asset) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {reading.reuse && (
            <Button
              type="button"
              className="h-auto min-h-11 min-w-0 max-w-full flex-auto whitespace-normal wrap-anywhere sm:flex-none"
              onClick={() => {
                showOverview?.();
                requestAnimationFrame(() => {
                  const target = document.getElementById('asset-overview-title');
                  target?.focus({ preventScroll: true });
                  target?.scrollIntoView({ block: 'start' });
                });
              }}
            >
              {m.subject_asset_reuse({}, options)}
              <ArrowDown aria-hidden />
            </Button>
          )}
          {asset && !reading.readerPreferencesPending && (
            <AssetVersionComparison
              key={JSON.stringify([reader.spoilerLevel, reader.suitability])}
              kind={kind}
              {...reading}
            />
          )}
          {asset && !inspected && localPreview(reading, kind)}
        </div>
      )}
      {components.map((field) => (
        <AssetLinks key={field.property} field={field} reading={reading} />
      ))}
    </div>
  );
}

export function AssetOverview({
  reading,
  galleryHref,
  lead,
  inspected,
}: {
  reading: AssetReading;
  galleryHref: string | undefined;
  lead: boolean;
  inspected?: boolean;
}) {
  const { subject, definitions, locale, reader, related, realm, fields, technical, components } = reading;
  const kind = fields.find((field) => field.property === 'rezics:assetKind')?.rows[0]?.content;
  const requirements = fields.find((field) => field.property === 'rezics:requires');
  const options = { locale: locale as never };
  const preview =
    !inspected &&
    assetGalleryPreview({ subject, related, definitions, locale, reader, realm, galleryHref }, (href, gallery) => (
      <OverviewSection title={m.subject_gallery({}, options)} headingId="asset-gallery" href={href}>
        {gallery}
      </OverviewSection>
    ));
  const files = fields.find((field) => field.property === 'rezics:hasFile');
  // The lead already shows the kind, version and formats. Keep linked Files separate from the version's terms.
  const compact = fields.filter(
    (field) =>
      (field.group === 'destination' && field.property !== 'schema:contentUrl') ||
      (field.group === 'fact' && ((!inspected && !reading.inspect) || field.property === 'rezics:licenseName')),
  );
  const connections = fields.filter(
    (field) =>
      field.group === 'connection' &&
      field !== requirements &&
      !components.includes(field) &&
      field !== files &&
      !(inspected && (inspectorField(field) || field.property === 'schema:author')),
  );
  const identity = pageText(subject.labels, locale);
  const packageSubject = ['rezics:Package', 'rezics:PackageRelease'].includes(subject.type);
  const facts = reading.reuse || compact.length > 0;
  const relatedDetails = technical.length > 0 || connections.length > 0 || packageSubject;
  return (
    <div data-slot="asset-overview" className="min-w-0 space-y-8">
      {!lead && <AssetLead reading={reading} />}
      <div
        className={cn(
          'grid min-w-0 items-start gap-7',
          facts && relatedDetails && 'lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,1fr)] lg:gap-10',
        )}
      >
        {facts && (
          <div className="min-w-0 space-y-6">
            <OverviewSection
              title={!reading.reuse ? m.subject_details({}, options) : m.subject_asset_reuse({}, options)}
              headingId="asset-overview-title"
              headingProps={{ tabIndex: -1 }}
              headingClassName="scroll-mt-32"
            >
              {reading.reuse && identity.text && (
                <p className="font-medium wrap-anywhere" lang={identity.lang}>
                  <bdi>{identity.text}</bdi>
                </p>
              )}
              {compact.length > 0 && <AssetRows {...reading} fields={compact} />}
              {reading.reuse && (
                <p className="max-w-prose text-sm text-muted-foreground">{m.subject_asset_rights({}, options)}</p>
              )}
              {files && <AssetLinks field={files} reading={reading} />}
            </OverviewSection>
            <CatalogueFileSources {...reading} />
          </div>
        )}
        {relatedDetails && (
          <div className="min-w-0 space-y-6">
            {packageSubject && <PackageDependencies {...reading} field={requirements} />}
            {technical.length > 0 && (
              <TechnicalDetails sprite={kind === 'sprite'} fields={technical} locale={locale} realm={realm} />
            )}
            {connections.length > 0 && (
              <OverviewSection headingId="asset-relations" title={m.subject_relations({}, options)}>
                <AssetRows {...reading} fields={connections} />
              </OverviewSection>
            )}
          </div>
        )}
      </div>
      {preview}
      {packageSubject && !reading.readerPreferencesPending && <PackagePlan {...reading} />}
      <AssetDiscovery {...reading} assetKind={kind} />
    </div>
  );
}
