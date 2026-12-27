import type { Static } from 'typebox';
import * as t from 'typebox/type';

import {
  OPENING_REQUEST_LIMIT,
  balance,
  closed,
  currency,
  description,
  exponent,
  id,
  int,
  intentFields,
  itemIds,
  money,
  region,
  seats,
  terms,
  text,
  time,
  timezone,
  title,
  total,
  venue,
  version,
  visibility,
  windowFields,
} from './fields.ts';
import { standingCommandSchemas, standingPageFields, standingQueryFields } from './standing.ts';
export { OPENING_BODY_LIMIT, OPENING_REQUEST_LIMIT } from './fields.ts';
export * from './standing.ts';

const activity = t.Object(
  {
    ...terms,
    cost: money,
    requirements: t.Array(t.Object({ resourceId: id, units: seats }, closed), { maxItems: 24 }),
  },
  closed,
);
const resource = t.Object({ id, name: text(100), capacity: seats, cost: money, available: t.Boolean() }, closed);
const windowSchema = t.Object({ ...windowFields, cost: money }, closed);
const automatic = t.Object({ pollHours: int(336, 1), confirmHours: int(336, 1) }, closed);
export const openingDefinitionSchema = t.Object(
  {
    title,
    venue,
    region: t.Optional(region),
    timezone,
    description,
    currency,
    exponent,
    automatic: t.Optional(automatic),
    activities: t.Array(activity, { minItems: 1, maxItems: 6 }),
    resources: t.Array(resource, { maxItems: 24 }),
    windows: t.Array(windowSchema, { maxItems: 16 }),
  },
  closed,
);
export const openingIntentSchema = t.Object(
  {
    activityIds: itemIds(6, 1),
    bid: t.Optional(money),
    ...intentFields,
  },
  closed,
);
export type OpeningActivity = Static<typeof activity>;
export type OpeningResource = Static<typeof resource>;
export type OpeningWindow = Static<typeof windowSchema>;
export type OpeningDefinition = Static<typeof openingDefinitionSchema>;
export type OpeningAutomatic = Static<typeof automatic>;
export type OpeningIntent = Static<typeof openingIntentSchema>;
export type OpeningVisibility = Static<typeof visibility>;

const blocker = t.Object(
  {
    kind: t.Union([
      t.Literal('closed'),
      t.Literal('past'),
      t.Literal('resource'),
      t.Literal('capacity'),
      t.Literal('minimum'),
      t.Literal('room'),
      t.Literal('shortfall'),
      t.Literal('empty'),
    ]),
    activityId: t.Optional(id),
    resourceId: t.Optional(id),
    missing: t.Optional(total),
  },
  closed,
);
const budgetLine = t.Object({ activityId: id, seats: total, revenue: total }, closed);
export const openingPlanSummarySchema = t.Object(
  {
    windowId: id,
    activityIds: itemIds(6),
    resourceIds: itemIds(24),
    lines: t.Array(budgetLine, { maxItems: 6 }),
    seats: total,
    revenue: total,
    activityCost: total,
    resourceCost: total,
    windowCost: money,
    net: balance,
    feasible: t.Boolean(),
    optimal: t.Boolean(),
    blockers: t.Array(blocker, { maxItems: 256 }),
  },
  closed,
);
const comparison = t.Object(
  {
    windowId: id,
    best: t.Union([openingPlanSummarySchema, t.Null()]),
    singles: t.Array(openingPlanSummarySchema, { maxItems: 6 }),
  },
  closed,
);
export type OpeningBlocker = Static<typeof blocker>;
export type OpeningPlanSummary = Static<typeof openingPlanSummarySchema>;
export type OpeningComparison = Static<typeof comparison>;

const host = { id, version };
const round = { id, roundId: id };
const hostRound = { ...round, version };
const invited = { ...round, intentId: id, activityId: id };
const publication = { definition: openingDefinitionSchema, visibility };
export const openingCommandSchema = t.Union([
  ...standingCommandSchemas,
  t.Object({ kind: t.Literal('seen'), id, noticeId: id }, closed),
  t.Object({ kind: t.Literal('create'), ...publication }, closed),
  t.Object({ kind: t.Literal('revise'), ...host, ...publication }, closed),
  t.Object({ kind: t.Literal('retire'), ...host }, closed),
  t.Object(
    { kind: t.Literal('request'), ...host, intentId: t.Union([id, t.Null()]), intent: openingIntentSchema },
    closed,
  ),
  t.Object({ kind: t.Literal('withdraw'), id, intentId: id }, closed),
  t.Object({ kind: t.Literal('poll'), ...host, deadline: time }, closed),
  t.Object({ kind: t.Literal('respond'), ...round, intentId: id, windowIds: itemIds(16) }, closed),
  t.Object(
    { kind: t.Literal('invite'), ...hostRound, windowId: id, activityIds: itemIds(6, 1), deadline: time },
    closed,
  ),
  t.Object({ kind: t.Literal('confirm'), ...invited, accept: t.Boolean() }, closed),
  t.Object({ kind: t.Literal('standby'), ...invited }, closed),
  t.Object({ kind: t.Literal('release'), ...hostRound }, closed),
  t.Object({ kind: t.Literal('book'), ...hostRound, lines: t.Array(budgetLine, { minItems: 1, maxItems: 6 }) }, closed),
  t.Object({ kind: t.Literal('cancel'), ...hostRound }, closed),
  t.Object({ kind: t.Literal('fulfill'), ...hostRound }, closed),
]);
export const openingReceiptSchema = t.Object(host, closed);
const cursor = t.String({ minLength: 1, maxLength: 4096, pattern: '^[A-Za-z0-9_.-]+$' });
export const openingQuerySchema = t.Object(
  {
    id: t.Optional(id),
    roundId: t.Optional(id),
    view: t.Optional(
      t.Union([
        t.Literal('directory'),
        t.Literal('mine'),
        t.Literal('hosting'),
        t.Literal('history'),
        t.Literal('inbox'),
        t.Literal('standing'),
        t.Literal('notices'),
      ]),
    ),
    ...standingQueryFields,
    subjectId: t.Optional(id),
    cursor: t.Optional(cursor),
  },
  closed,
);
export type OpeningCommand = Static<typeof openingCommandSchema>;
export type OpeningReceipt = Static<typeof openingReceiptSchema>;
export type OpeningQuery = Static<typeof openingQuerySchema>;

const phase = t.Union([t.Literal('pool'), t.Literal('poll'), t.Literal('confirm'), t.Literal('retired')]);
const card = {
  id,
  version,
  title,
  venue,
  region: t.Optional(region),
  timezone,
  currency,
  exponent,
  visibility,
  phase,
  owned: t.Boolean(),
  requested: t.Boolean(),
  booked: t.Boolean(),
  activities: t.Array(t.Object(terms, closed), { minItems: 1, maxItems: 6 }),
};
const summary = t.Object(card, closed);
const publicWindow = t.Object(windowFields, closed);
const activeRound = t.Object(
  {
    roundId: id,
    deadline: time,
    automatic: t.Optional(t.Boolean()),
    windowId: t.Optional(id),
    activityIds: t.Optional(itemIds(6, 1)),
  },
  closed,
);
const mine = t.Object(
  {
    intentId: id,
    intent: openingIntentSchema,
    eligibleWindowIds: itemIds(16),
    availableWindowIds: t.Optional(itemIds(16)),
    invitedActivityId: t.Optional(id),
    accepted: t.Optional(t.Boolean()),
    standbyActivityIds: itemIds(6),
    bookingRoundId: t.Optional(id),
  },
  closed,
);
const management = t.Object(
  {
    definition: openingDefinitionSchema,
    requestCount: int(OPENING_REQUEST_LIMIT),
    responseCount: int(OPENING_REQUEST_LIMIT),
    invitedCount: int(OPENING_REQUEST_LIMIT),
    confirmedCount: int(OPENING_REQUEST_LIMIT),
    windows: t.Array(comparison, { maxItems: 16 }),
    best: t.Union([openingPlanSummarySchema, t.Null()]),
  },
  closed,
);
const detail = t.Object(
  {
    ...card,
    description,
    windows: t.Array(publicWindow, { maxItems: 16 }),
    full: t.Boolean(),
    round: t.Optional(activeRound),
    mine: t.Optional(mine),
    organizer: t.Optional(management),
  },
  closed,
);
const attempt = t.Object(
  {
    roundId: id,
    title,
    venue,
    timezone,
    currency,
    exponent,
    status: t.Union([t.Literal('released'), t.Literal('booked'), t.Literal('cancelled'), t.Literal('fulfilled')]),
    createdAt: time,
    resolvedAt: t.Optional(time),
    window: t.Optional(publicWindow),
    activities: t.Array(t.Object(terms, closed), { maxItems: 6 }),
    mine: t.Optional(t.Object({ activityId: id, seats: int(8, 1), unitPrice: money }, closed)),
    plan: t.Optional(openingPlanSummarySchema),
  },
  closed,
);
const notice = t.Object(
  {
    noticeId: id,
    id,
    roundId: id,
    title,
    venue,
    createdAt: time,
    deadline: t.Optional(time),
    kind: t.Union([
      t.Literal('poll'),
      t.Literal('confirm'),
      t.Literal('booked'),
      t.Literal('cancelled'),
      t.Literal('released'),
      t.Literal('fulfilled'),
      t.Literal('ready'),
    ]),
  },
  closed,
);
export type OpeningNotice = Static<typeof notice>;
export const openingPageSchema = t.Object(
  {
    ...standingPageFields,
    notices: t.Optional(t.Array(notice, { maxItems: 20 })),
    items: t.Array(summary, { maxItems: 20 }),
    detail: t.Optional(detail),
    history: t.Optional(t.Array(attempt, { maxItems: 20 })),
    nextCursor: t.Union([cursor, t.Null()]),
  },
  closed,
);
export type OpeningCard = Static<typeof summary>;
export type OpeningDetail = Static<typeof detail>;
export type OpeningAttempt = Static<typeof attempt>;
export type OpeningPage = Static<typeof openingPageSchema>;
export type OpeningPhase = Static<typeof phase>;
export type OpeningManagement = Static<typeof management>;
export type OpeningParticipation = Static<typeof mine>;
export type OpeningPublicWindow = Static<typeof publicWindow>;
export type OpeningPublicActivity = OpeningCard['activities'][number];
export type OpeningRound = Static<typeof activeRound>;
