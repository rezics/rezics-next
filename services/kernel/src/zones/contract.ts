import { SubjectSummarySchema } from '../semantic/contract/index.ts';
import { memoizedValue } from '../memoized.ts';
import {
  APPEARANCE,
  ASSET_QUERY_LIMIT,
  ASSET_SELECTION_LIMIT,
  ASSET_VALUE_LIMIT,
  MAX_BOOK_FILTERS,
  MAX_LIST_GROUPS,
  MAX_ZONE_PAGES,
  MAX_ZONE_SCOPE,
  MAX_ZONE_DIRECTORY_SECTIONS,
  MAX_ZONE_INTRODUCTION_LENGTH,
  MAX_ZONE_PAGE_ALIASES,
  ZONE_PAGE_ID_PATTERN,
  ZONE_ROUTE_MAX_LENGTH,
  ZONE_ROUTE_PATTERN,
  UI_LOCALES,
  VIEWS,
  ZONE_HEADER_MODES,
  plainText,
  localizedText,
  type CompositionDocument,
  type ZoneConfiguration,
} from '@rezics/composition';
import { BOOK_CHARACTER_BANDS, type BookCharacterBand } from '@rezics/filter';
import { t } from 'elysia';
import type { Static, TLiteral, TOptional, TSchema, TUnion } from 'typebox';
import { geoScopedClusterRequestSchema } from '../geo/http-schema.ts';
import { eventSchemas } from '../search/index.ts';
import { extendPageResponseSchema } from '../presentation/http/page-contract.ts';
import { zoneCollectionResourceSchema } from './collection-port.ts';

const closed = { additionalProperties: false } as const;
const MAX_ZONE_MOUNTS = 16;

type LiteralTuple<Values extends readonly [string, ...string[]]> = {
  -readonly [Index in keyof Values]: TLiteral<Extract<Values[Index], string>>;
};

function literalUnion<const Values extends readonly [string, ...string[]]>(
  values: Values,
): TUnion<LiteralTuple<Values>> {
  const literals = values.map((value) => t.Literal(value)) as unknown as LiteralTuple<Values>;
  return t.Union(literals) as unknown as TUnion<LiteralTuple<Values>>;
}

export function ZonePrimaryLanguageSchema() {
  return memoizedValue(ZonePrimaryLanguageSchema, () => literalUnion(UI_LOCALES));
}

type OptionalLocaleProperties<Locales extends readonly string[], Value extends TSchema> = {
  [Locale in Locales[number]]: TOptional<Value>;
};

function optionalLocaleProperties<const Locales extends readonly string[], Value extends TSchema>(
  locales: Locales,
  value: Value,
): OptionalLocaleProperties<Locales, Value> {
  return Object.fromEntries(locales.map((locale) => [locale, t.Optional(value)])) as OptionalLocaleProperties<
    Locales,
    Value
  >;
}

function safeLabelSchema() {
  return memoizedValue(safeLabelSchema, () => t.Intersect([plainText({ maxLength: 80 }), t.String({ minLength: 1 })]));
}
function configurationLabelsSchema() {
  return memoizedValue(configurationLabelsSchema, () =>
    t.Object(optionalLocaleProperties(UI_LOCALES, safeLabelSchema()), closed),
  );
}
function publicLabelsSchema() {
  return memoizedValue(publicLabelsSchema, () =>
    t.Object(optionalLocaleProperties(UI_LOCALES, safeLabelSchema()), closed),
  );
}
function introductionsSchema() {
  return memoizedValue(introductionsSchema, () =>
    t.Object(
      optionalLocaleProperties(
        UI_LOCALES,
        t.Intersect([plainText({ maxLength: MAX_ZONE_INTRODUCTION_LENGTH }), t.String({ minLength: 1 })]),
      ),
      closed,
    ),
  );
}

function zoneRouteSchema() {
  return memoizedValue(zoneRouteSchema, () =>
    t.String({ maxLength: ZONE_ROUTE_MAX_LENGTH, pattern: ZONE_ROUTE_PATTERN }),
  );
}
function aliasSchema() {
  return memoizedValue(aliasSchema, () =>
    t.String({ minLength: 1, maxLength: ZONE_ROUTE_MAX_LENGTH, pattern: ZONE_ROUTE_PATTERN }),
  );
}
const routedUuidPattern = '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\\s\\S])';
const routedUuidSchema = t.String({ minLength: 36, maxLength: 36, pattern: routedUuidPattern });
const visibilitySchema = t.Union([t.Literal('private'), t.Literal('unlisted'), t.Literal('public')]);
const revisionSchema = t.String({ pattern: '^[1-9][0-9]*(?![\\s\\S])' });
function headerModeSchema() {
  return memoizedValue(headerModeSchema, () => t.Optional(literalUnion(ZONE_HEADER_MODES)));
}

function zoneImageSchema() {
  return memoizedValue(zoneImageSchema, () =>
    t.Object(
      {
        id: routedUuidSchema,
        format: t.Union([t.Literal('webp'), t.Literal('avif')]),
        width: t.Integer({ minimum: 1, maximum: 8192 }),
        height: t.Integer({ minimum: 1, maximum: 8192 }),
      },
      closed,
    ),
  );
}

function appearanceProperties() {
  return memoizedValue(
    appearanceProperties,
    () =>
      ({
        density: t.Optional(literalUnion(APPEARANCE.density)),
        radius: t.Optional(literalUnion(APPEARANCE.radius)),
        surface: t.Optional(literalUnion(APPEARANCE.surface)),
        cover: t.Optional(literalUnion(APPEARANCE.cover)),
        headingScale: t.Optional(literalUnion(APPEARANCE.headingScale)),
      }) satisfies { [Key in keyof typeof APPEARANCE]: TSchema },
  );
}

function appearanceSchema() {
  return memoizedValue(appearanceSchema, () => t.Object(appearanceProperties(), closed));
}
function navigationItemSchema() {
  return memoizedValue(navigationItemSchema, () => t.Object({ route: zoneRouteSchema() }, closed));
}

/** Public Zone fields only. Configuration, owner, mount, and scope data stay private. */
export function ZonePublicSchema() {
  return memoizedValue(ZonePublicSchema, () =>
    t.Object(
      {
        id: routedUuidSchema,
        revision: revisionSchema,
        labels: publicLabelsSchema(),
        // The primary language can be withheld independently of individual translations.
        primaryLanguage: t.Union([ZonePrimaryLanguageSchema(), t.Null()]),
        visibility: visibilitySchema,
        appearance: appearanceSchema(),
        headerMode: headerModeSchema(),
        sidebar: t.Optional(t.Boolean()),
        avatar: t.Optional(zoneImageSchema()),
        headerArtwork: t.Optional(zoneImageSchema()),
        navigation: t.Array(navigationItemSchema(), { maxItems: MAX_ZONE_PAGES }),
      },
      closed,
    ),
  );
}

function pageViewSchema() {
  return memoizedValue(pageViewSchema, () => literalUnion(VIEWS));
}
function pageTargetSchema() {
  return memoizedValue(pageTargetSchema, () =>
    t.Union([
      t.Object({ route: zoneRouteSchema() }, closed),
      t.Object({ subject: routedUuidSchema, view: t.Optional(pageViewSchema()) }, closed),
    ]),
  );
}
const pageLanguagesSchema = t.Array(
  t.String({
    maxLength: 35,
    pattern: '^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$',
  }),
  { minItems: 1, maxItems: 8, uniqueItems: true },
);

export const BOOK_CLASSIFICATION_LIMIT = 16;
const nodeKey = t.String({ pattern: '^[A-Za-z0-9_-]{1,64}(?![\\s\\S])' });
const bookId = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\\s\\S])' });
const bookFilter = {
  node: nodeKey,
  property: t.Union([t.Literal('schema:keywords'), t.Literal('schema:genre')]),
  scheme: bookId,
  concept: bookId,
};
function assetFilter() {
  const assetValue = t.String({ minLength: 1, maxLength: ASSET_VALUE_LIMIT });
  const assetTerms = t.Array(assetValue, { minItems: 1, maxItems: ASSET_SELECTION_LIMIT, uniqueItems: true });
  return t.Object(
    {
      node: nodeKey,
      category: t.Optional(nodeKey),
      channel: t.Optional(routedUuidSchema),
      author: t.Optional(routedUuidSchema),
      query: t.Optional(t.String({ minLength: 1, maxLength: ASSET_QUERY_LIMIT })),
      formats: t.Optional(assetTerms),
      licenses: t.Optional(assetTerms),
      compatibleWith: t.Optional(t.Object({ id: routedUuidSchema, versionConstraint: t.Optional(assetValue) }, closed)),
      sort: t.Optional(t.Union([t.Literal('name'), t.Literal('collections')])),
    },
    closed,
  );
}

function listSelection() {
  return memoizedValue(listSelection, () =>
    t.Object(
      {
        asset: t.Optional(assetFilter()),
        events: t.Optional(eventSchemas().eventSelectionSchema),
        tabs: t.Optional(t.Record(nodeKey, nodeKey, { ...closed, maxProperties: MAX_LIST_GROUPS })),
        characterBands: t.Optional(
          t.Record(
            nodeKey,
            t.Array(t.Unsafe<BookCharacterBand>(t.Union(BOOK_CHARACTER_BANDS.map((band) => t.Literal(band)))), {
              minItems: 1,
              maxItems: BOOK_CHARACTER_BANDS.length,
              uniqueItems: true,
            }),
            { ...closed, minProperties: 1, maxProperties: MAX_LIST_GROUPS },
          ),
        ),
        filters: t.Optional(t.Array(t.Object(bookFilter, closed), { maxItems: MAX_BOOK_FILTERS, uniqueItems: true })),
      },
      closed,
    ),
  );
}

export function ZonePageRequestSchema() {
  return memoizedValue(ZonePageRequestSchema, () =>
    t.Object(
      {
        target: pageTargetSchema(),
        languages: t.Optional(pageLanguagesSchema),
        selection: t.Optional(listSelection()),
        geoClusters: t.Optional(geoScopedClusterRequestSchema),
      },
      {
        ...closed,
        if: { required: ['selection'] },
        then: { properties: { target: { required: ['route'] }, geoClusters: false } },
      },
    ),
  );
}

/** The existing common page response with a top-level public Zone shell. */
export function ZonePageResponseSchema() {
  return memoizedValue(ZonePageResponseSchema, () =>
    extendPageResponseSchema({
      zone: ZonePublicSchema(),
      alias: t.Optional(aliasSchema()),
      classifications: t.Optional(
        t.Array(t.Object({ ...bookFilter, label: t.String({ minLength: 1 }) }, closed), {
          maxItems: BOOK_CLASSIFICATION_LIMIT,
        }),
      ),
    }),
  );
}

// Keep the shared CompositionDocument envelope; resource commands apply validateZoneConfiguration
// for registry-specific admission.
const compositionNodeSchema = t.Object(
  {
    type: t.String(),
    props: t.Object({ id: t.String() }, { additionalProperties: t.Any() }),
  },
  closed,
);
const compositionDocumentSchema = t.Unsafe<CompositionDocument>(
  t.Object(
    {
      root: t.Object({ props: t.Record(t.String(), t.Any()) }, closed),
      content: t.Array(compositionNodeSchema),
    },
    closed,
  ),
);
function zoneConfigurationSchema() {
  return memoizedValue(zoneConfigurationSchema, () =>
    t.Unsafe<ZoneConfiguration>(
      t.Object(
        {
          labels: configurationLabelsSchema(),
          primaryLanguage: ZonePrimaryLanguageSchema(),
          headerMode: headerModeSchema(),
          sidebar: t.Optional(t.Boolean()),
          avatarMediaId: t.Optional(routedUuidSchema),
          headerArtworkMediaId: t.Optional(routedUuidSchema),
          introductions: t.Optional(introductionsSchema()),
          pages: t.Array(
            t.Object(
              {
                id: t.String({ pattern: ZONE_PAGE_ID_PATTERN }),
                route: zoneRouteSchema(),
                aliases: t.Optional(t.Array(aliasSchema(), { maxItems: MAX_ZONE_PAGE_ALIASES, uniqueItems: true })),
                document: compositionDocumentSchema,
              },
              closed,
            ),
            {
              minItems: 1,
              maxItems: MAX_ZONE_PAGES,
            },
          ),
          scope: t.Array(t.String(), { maxItems: MAX_ZONE_SCOPE }),
        },
        closed,
      ),
    ),
  );
}
const mountsSchema = t.Array(routedUuidSchema, { maxItems: MAX_ZONE_MOUNTS, uniqueItems: true });

/** Complete create command input, before registry and saved-filter validation. */
export function ZoneCreateInputSchema() {
  return memoizedValue(ZoneCreateInputSchema, () =>
    t.Object({ configuration: zoneConfigurationSchema(), mounts: mountsSchema, visibility: visibilitySchema }, closed),
  );
}

/** Duplication takes a new name. Only the source owner can supply the layout. */
export function ZoneDuplicateInputSchema() {
  return memoizedValue(ZoneDuplicateInputSchema, () =>
    t.Object({ labels: configurationLabelsSchema(), primaryLanguage: ZonePrimaryLanguageSchema() }, closed),
  );
}

/** Complete configure command input, before registry and saved-filter validation. */
export function ZoneConfigureInputSchema() {
  return memoizedValue(ZoneConfigureInputSchema, () =>
    t.Object({ configuration: zoneConfigurationSchema(), mounts: mountsSchema }, closed),
  );
}

export type ZonePublic = Static<ReturnType<typeof ZonePublicSchema>>;
export type ZonePageRequest = Static<ReturnType<typeof ZonePageRequestSchema>>;
export type ZonePageResponse = Static<ReturnType<typeof ZonePageResponseSchema>>;
export type ZoneCreateInput = Static<ReturnType<typeof ZoneCreateInputSchema>>;
export type ZoneDuplicateInput = Static<ReturnType<typeof ZoneDuplicateInputSchema>>;
export type ZoneConfigureInput = Static<ReturnType<typeof ZoneConfigureInputSchema>>;

// Additive resource envelopes. Page schemas above retain their common presentation ABI.
export function ZoneOwnedSchema() {
  return memoizedValue(ZoneOwnedSchema, () =>
    t.Object(
      {
        ...ZonePublicSchema().properties,
        ownerId: routedUuidSchema,
        deletedAt: t.Union([t.String({ format: 'date-time' }), t.Null()]),
        restoreUntil: t.Union([t.String({ format: 'date-time' }), t.Null()]),
      },
      closed,
    ),
  );
}
export function ZoneResponseSchema() {
  return memoizedValue(ZoneResponseSchema, () => t.Object({ zone: ZoneOwnedSchema() }, closed));
}
export function ZoneMetadataResponseSchema() {
  return memoizedValue(ZoneMetadataResponseSchema, () => t.Object({ zone: ZonePublicSchema() }, closed));
}
export function ZoneConfigurationResponseSchema() {
  return memoizedValue(ZoneConfigurationResponseSchema, () =>
    t.Object(
      {
        zone: ZoneOwnedSchema(),
        configuration: zoneConfigurationSchema(),
        mounts: mountsSchema,
      },
      closed,
    ),
  );
}
export function ZoneListSchema() {
  return memoizedValue(ZoneListSchema, () =>
    t.Object({ zones: t.Array(ZoneOwnedSchema(), { maxItems: 100 }), next: t.Union([t.String(), t.Null()]) }, closed),
  );
}
function ZoneDirectoryEntrySchema() {
  return memoizedValue(ZoneDirectoryEntrySchema, () => {
    const { id, labels, primaryLanguage } = ZonePublicSchema().properties;
    return t.Object(
      {
        id,
        labels,
        primaryLanguage,
        introductions: t.Optional(introductionsSchema()),
        sections: t.Array(
          t.Object(
            {
              route: zoneRouteSchema(),
              title: t.Unsafe<string | Record<string, string>>(localizedText({ maxLength: 120 })),
            },
            closed,
          ),
          { maxItems: MAX_ZONE_DIRECTORY_SECTIONS },
        ),
      },
      closed,
    );
  });
}
export function ZoneDirectorySchema() {
  return memoizedValue(ZoneDirectorySchema, () =>
    t.Object(
      {
        zones: t.Array(ZoneDirectoryEntrySchema(), { maxItems: 24 }),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}
export type ZoneDirectoryPage = Static<ReturnType<typeof ZoneDirectorySchema>>;
export const ZonePublishInputSchema = t.Object({ visibility: visibilitySchema }, closed);
/** Takedown and its release name 1-16 exact RFC 6901 pointers into the Zone configuration or its mounts. */
const takedownPointerSchema = t.String({ maxLength: 512, pattern: '^(?:/(?:[^/~]|~[01])*)+$' });
export const ZoneTakedownInputSchema = t.Object(
  { pointers: t.Array(takedownPointerSchema, { minItems: 1, maxItems: 16, uniqueItems: true }) },
  closed,
);
export type ZoneTakedownInput = Static<typeof ZoneTakedownInputSchema>;
const reasonSchema = t.String({ minLength: 1, maxLength: 2000 });
export const ZoneHoldInputSchema = t.Object({ reason: reasonSchema }, closed);
export type ZoneHoldInput = Static<typeof ZoneHoldInputSchema>;
export const ZonePurgeInputSchema = t.Object(
  { reason: t.Optional(reasonSchema), order: t.Optional(t.String({ minLength: 1, maxLength: 255 })) },
  closed,
);
export type ZonePurgeInput = Static<typeof ZonePurgeInputSchema>;
export const ZoneHoldResponseSchema = t.Object({ id: routedUuidSchema, held: t.Boolean() }, closed);
export const ZonePurgeResponseSchema = t.Object({ id: routedUuidSchema, state: t.Literal('purge_pending') }, closed);
export type ZoneOwned = Static<ReturnType<typeof ZoneOwnedSchema>>;
export type ZoneResponse = Static<ReturnType<typeof ZoneResponseSchema>>;
export type ZoneMetadataResponse = Static<ReturnType<typeof ZoneMetadataResponseSchema>>;
export type ZoneConfigurationResponse = Static<ReturnType<typeof ZoneConfigurationResponseSchema>>;
export type ZoneList = Static<ReturnType<typeof ZoneListSchema>>;
export type ZonePublishInput = Static<typeof ZonePublishInputSchema>;

function zoneSubjectListItemSchema() {
  return memoizedValue(zoneSubjectListItemSchema, () =>
    t.Object(
      {
        id: routedUuidSchema,
        type: t.String(),
        labels: t.Record(t.String(), t.String()),
        summary: SubjectSummarySchema,
      },
      closed,
    ),
  );
}

/** Canonical UUID membership page. Continuation uses the default list-cursor profile. */
export function ZoneSubjectListResponseSchema() {
  return memoizedValue(ZoneSubjectListResponseSchema, () =>
    t.Object(
      {
        subjects: t.Array(zoneSubjectListItemSchema(), { maxItems: 100 }),
        next: t.Union([t.String({ minLength: 1, maxLength: 4096, pattern: '^[A-Za-z0-9_-]+$' }), t.Null()]),
      },
      closed,
    ),
  );
}

export type ZoneSubjectListItem = Static<ReturnType<typeof zoneSubjectListItemSchema>>;
export type ZoneSubjectListResponse = Static<ReturnType<typeof ZoneSubjectListResponseSchema>>;

/** Mounted Collection summaries use the Collection owner's existing safe resource projection. */
export function ZoneCollectionListResponseSchema() {
  return memoizedValue(ZoneCollectionListResponseSchema, () =>
    t.Object(
      {
        collections: t.Array(zoneCollectionResourceSchema(), { maxItems: 100 }),
        next: t.Union([t.String(), t.Null()]),
      },
      closed,
    ),
  );
}

export type ZoneCollectionListResponse = Static<ReturnType<typeof ZoneCollectionListResponseSchema>>;
