import { ATLAS_EVENTS } from '../atlas/events.ts';
import { TEMPLATE_EVENTS } from '../templates/events.ts';
import { PLACE_EVENTS } from '../geo/gazetteer/events.ts';
import { memoizedValue } from '../memoized.ts';
import {
  DISCOVERY_CREDIT_EVENTS,
  RECENT_SEARCH_EVENTS,
  TRENDING_SEARCH_EVENTS,
  SEARCH_ERASURE_EVENTS,
} from '../search/query-events.ts';
import { Type } from 'typebox';
import { ZONE_EVENTS } from '../zones/events.ts';
import { accountEventTypes } from './account-events.ts';
import { COMMERCE_EVENTS } from '../commerce/events.ts';
import { COMMUNITY_EVENTS } from '../community/events.ts';
import { contentDeclaredEvents } from '../content/declared-catalogue.ts';
import { FOOTPRINT_EVENTS } from '../footprint/events.ts';
import { LIBRARY_EVENTS } from '../library/events.ts';
import { GEO_SUBSCRIPTION_EVENTS } from '../library/geo-subscription-events.ts';
import { launcherEvents } from '../launcher/events.ts';
import { RATING_EVENTS } from '../rating/events.ts';
import { IDENTITY_SCOPE_PREARM_EVENTS, SEMANTIC_EVENTS } from '../semantic/events.ts';
import { SEARCH_IDENTITY_EVENTS } from '../search/identity-epoch-participant-events.ts';

const UUID = '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
const digest = Type.String({ pattern: '^sha256:[0-9a-f]{64}$' });
const spatialEvents = Object.fromEntries(
  ['frame', 'anchor', 'binding'].flatMap((resource) =>
    ['create', 'revise', 'delete'].map((action) => [
      `com.rezics.geo.spatial.${resource}.${action}.v1`,
      Type.Object({}, { additionalProperties: false }),
    ]),
  ),
);

export function productEventTypes() {
  return memoizedValue(
    productEventTypes,
    () =>
      ({
        ...accountEventTypes(),
        'com.rezics.history.minimized.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.history.family-coverage-advanced.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.economy.market.repair_accepted.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.economy.inference.reconciled.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.path.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.opening.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.application-data.changed.v1': Type.Object({}, { additionalProperties: false }),
        ...DISCOVERY_CREDIT_EVENTS,
        ...RECENT_SEARCH_EVENTS,
        ...SEARCH_ERASURE_EVENTS,
        ...TRENDING_SEARCH_EVENTS,
        ...ZONE_EVENTS,
        ...COMMERCE_EVENTS,
        ...COMMUNITY_EVENTS(),
        ...contentDeclaredEvents(),
        ...FOOTPRINT_EVENTS,
        'com.rezics.access.private-file.changed.v1': Type.Object({}, { additionalProperties: false }),
        'com.rezics.access.trash.changed.v1': Type.Object({}, { additionalProperties: false }),
        ...PLACE_EVENTS,
        ...spatialEvents,
        ...LIBRARY_EVENTS,
        ...GEO_SUBSCRIPTION_EVENTS,
        ...launcherEvents(),
        ...ATLAS_EVENTS,
        ...TEMPLATE_EVENTS,
        ...RATING_EVENTS(),
        ...SEMANTIC_EVENTS,
        ...IDENTITY_SCOPE_PREARM_EVENTS,
        ...SEARCH_IDENTITY_EVENTS,
        'com.rezics.definitions.published.v1': Type.Object({ digest }, { additionalProperties: false }),
        'com.rezics.definitions.activated.v1': Type.Object(
          { digest, head: Type.Integer({ minimum: 1 }) },
          { additionalProperties: false },
        ),
        'com.rezics.presentation.profile.published.v1': Type.Object({ digest }, { additionalProperties: false }),
        'com.rezics.presentation.profile.activated.v1': Type.Object(
          { digest, head: Type.Integer({ minimum: 1 }) },
          { additionalProperties: false },
        ),
        'com.rezics.subject.created.v1': Type.Object(
          { id: Type.String({ pattern: UUID }) },
          { additionalProperties: false },
        ),
        'com.rezics.subject.visibility_changed.v1': Type.Object(
          {
            id: Type.String({ pattern: UUID }),
            visibility: Type.Union([Type.Literal('visible'), Type.Literal('hidden'), Type.Literal('taken_down')]),
            security_revision: Type.Integer({ minimum: 1 }),
          },
          { additionalProperties: false },
        ),
        'com.rezics.subject.statement_visibility_changed.v1': Type.Object(
          {
            id: Type.String({ pattern: UUID }),
            candidate: Type.String({ pattern: UUID }),
            visibility: Type.Union([Type.Literal('visible'), Type.Literal('hidden'), Type.Literal('taken_down')]),
            security_revision: Type.Integer({ minimum: 1 }),
          },
          { additionalProperties: false },
        ),
        'com.rezics.semantic.context.created.v1': Type.Object(
          { id: Type.String({ pattern: UUID }) },
          { additionalProperties: false },
        ),
      }) as const,
  );
}
