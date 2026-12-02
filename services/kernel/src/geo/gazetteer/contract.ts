import type { Source } from '@rezics/definitions/bulk';
import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { PlaceBoundarySourceSchema, type PlaceBoundary } from './boundary-contract.ts';

const closed = { additionalProperties: false } as const;
const uuid = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const qid = Type.String({ pattern: '^Q[1-9][0-9]{0,15}$' });
const claimId = Type.String({ pattern: '^[Qq][1-9][0-9]{0,15}\\$[A-Fa-f0-9]{8}(-[A-Fa-f0-9]{4}){3}-[A-Fa-f0-9]{12}$' });
const scalar = (maxLength: number) => Type.String({ minLength: 1, maxLength });
const localized = {
  language: Type.String({ pattern: '^[A-Za-z0-9]{1,8}(-[A-Za-z0-9]{1,8}){0,7}$' }),
  value: scalar(360),
};
const claimParents = Type.Array(Type.Object({ externalId: qid, claimId }, closed), { maxItems: 12 });
const points = Type.Array(
  Type.Object(
    {
      coordinates: Type.Tuple([
        Type.Number({ minimum: -180, maximum: 180 }),
        Type.Number({ minimum: -90, maximum: 90 }),
      ]),
      accuracyMeters: Type.Union([Type.Number({ minimum: 0, maximum: 40_100_000 }), Type.Null()]),
      claimId,
    },
    closed,
  ),
  { maxItems: 12 },
);
export const PlaceKindSchema = Type.Union([
  Type.Literal('country'),
  Type.Literal('administrativeArea'),
  Type.Literal('city'),
  Type.Literal('venue'),
  Type.Literal('place'),
  Type.Literal('address'),
]);
export const PlaceAddressSchema = Type.Object(
  {
    lines: Type.Array(Type.Object(localized, closed), { maxItems: 16 }),
    postalCode: Type.Optional(scalar(40)),
  },
  closed,
);
export const PlaceSourceSchema = Type.Object(
  {
    source: Type.Literal('wikidata'),
    external_id: qid,
    record_revision: Type.String({ pattern: '^[1-9][0-9]{0,15}$' }),
    digest: Type.String({ pattern: '^[0-9a-f]{64}$' }),
    converter_revision: Type.Literal('wikidata-place@1'),
    field_group: Type.Literal('facts'),
  },
  closed,
);
export const PlaceSnapshotSchema = Type.Object(
  {
    source: PlaceSourceSchema,
    citation: scalar(200),
    kind: PlaceKindSchema,
    names: Type.Array(
      Type.Object({ ...localized, kind: Type.Union([Type.Literal('primary'), Type.Literal('alias')]) }, closed),
      { minItems: 1, maxItems: 64 },
    ),
    parents: claimParents,
    countries: Type.Optional(claimParents),
    japanMunicipalityCodes: Type.Optional(
      Type.Array(Type.Object({ code: Type.String({ pattern: '^[0-9]{6}$' }), claimId }, closed), { maxItems: 12 }),
    ),
    address: Type.Optional(PlaceAddressSchema),
    points,
    gaps: Type.Optional(
      Type.Array(Type.Object({ property: scalar(20), reason: scalar(80), claimId: Type.Optional(claimId) }, closed), {
        maxItems: 64,
      }),
    ),
  },
  closed,
);
export const PlaceDetailsInputSchema = Type.Object({ subjectId: uuid, versionId: Type.Optional(uuid) }, closed);
export const PlaceDetailsSchema = Type.Object(
  {
    subjectId: uuid,
    versionId: uuid,
    kind: PlaceKindSchema,
    names: PlaceSnapshotSchema.properties.names,
    parents: Type.Array(uuid),
    address: Type.Optional(PlaceAddressSchema),
    geometryVersionId: Type.Union([uuid, Type.Null()]),
    geometrySource: Type.Optional(PlaceBoundarySourceSchema),
    geometryCitation: Type.Optional(scalar(200)),
    source: PlaceSourceSchema,
    citation: scalar(200),
  },
  closed,
);
export const PlaceProposalSchema = Type.Object({ subjectId: uuid, snapshot: PlaceSnapshotSchema }, closed);
export const PlaceAdoptionSchema = Type.Object(
  {
    subjectId: uuid,
    candidateId: uuid,
    expectedVersionId: Type.Union([uuid, Type.Null()]),
    previousSourceSubjectId: Type.Optional(uuid),
    parents: Type.Array(Type.Object({ subjectId: uuid, claimId }, closed), { maxItems: 12 }),
    geometry: Type.Union([
      Type.Object({ claimId }, closed),
      Type.Object({ boundaryCandidateId: uuid }, closed),
      Type.Null(),
    ]),
  },
  closed,
);
export const PlaceRetirementSchema = Type.Object(
  {
    subjectId: uuid,
    expectedVersionId: uuid,
    transition: Type.Union([
      Type.Object({ kind: Type.Literal('correction') }, closed),
      Type.Object({ kind: Type.Literal('withdrawal') }, closed),
      Type.Object({ kind: Type.Literal('merge'), successorId: uuid }, closed),
      Type.Object(
        { kind: Type.Literal('split'), successorIds: Type.Array(uuid, { minItems: 2, maxItems: 12 }) },
        closed,
      ),
    ]),
  },
  closed,
);

export type PlaceKind = Static<typeof PlaceKindSchema>;
export type PlaceAddress = Static<typeof PlaceAddressSchema>;
export type PlaceSource = Source & Static<typeof PlaceSourceSchema>;
export type PlaceGeometrySource = PlaceSource | PlaceBoundary['source'];
export type PlaceSnapshot = Static<typeof PlaceSnapshotSchema>;
export type PlaceDetailsInput = Static<typeof PlaceDetailsInputSchema>;
export type PlaceDetails = Static<typeof PlaceDetailsSchema>;
export type PlaceProposal = Static<typeof PlaceProposalSchema>;
export type PlaceAdoption = Static<typeof PlaceAdoptionSchema>;
export type PlaceRetirement = Static<typeof PlaceRetirementSchema>;
export type PlaceVersionRef = { subjectId: string; versionId: string };

export type PlaceVersion = PlaceVersionRef & {
  kind: PlaceKind;
  names: PlaceSnapshot['names'];
  parents: string[];
  address?: PlaceAddress;
  geometryVersionId: string | null;
};

export class PlaceInputError extends Error {}
export class PlaceConflictError extends Error {}
export class PlaceNotFoundError extends Error {}

export const normalizePlaceKey = (value: string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');

function usable(value: string, bytes: number): boolean {
  return (
    value.isWellFormed() &&
    !/[\u0000-\u001f\u007f-\u009f]/u.test(value) &&
    normalizePlaceKey(value) !== '' &&
    Buffer.byteLength(normalizePlaceKey(value)) <= bytes
  );
}

export function validatePlaceProposal(input: unknown): asserts input is PlaceProposal {
  if (!Value.Check(PlaceProposalSchema, input)) throw new PlaceInputError('Invalid place proposal');
  const { source, citation, names, parents, points, address, countries, gaps, japanMunicipalityCodes } = input.snapshot;
  const expected = `https://www.wikidata.org/wiki/Special:EntityData/${source.external_id}.json?revision=${source.record_revision}`;
  const rows = [...parents, ...points, ...(countries ?? []), ...(japanMunicipalityCodes ?? [])];
  if (
    citation !== expected ||
    !Number.isSafeInteger(Number(source.record_revision)) ||
    !names.some((name) => name.kind === 'primary') ||
    names.some((name) => !usable(name.value, 512)) ||
    (address &&
      ((!address.lines.length && !address.postalCode) ||
        (address.postalCode && !usable(address.postalCode, 64)) ||
        address.lines.some((line) => !usable(line.value, 512)))) ||
    new Set(rows.map((row) => row.claimId.toLowerCase())).size !== rows.length ||
    [...rows, ...(gaps ?? [])].some(
      (row) => row.claimId && row.claimId.split('$', 1)[0]!.toUpperCase() !== source.external_id,
    ) ||
    parents.some((parent) => parent.externalId === source.external_id)
  )
    throw new PlaceInputError('Place evidence does not match its source');
}

export function validatePlaceAdoption(input: unknown): asserts input is PlaceAdoption {
  if (!Value.Check(PlaceAdoptionSchema, input)) throw new PlaceInputError('Invalid place selection');
  if (
    input.previousSourceSubjectId === input.subjectId ||
    input.parents.some((parent) => parent.subjectId === input.subjectId) ||
    new Set(input.parents.map((parent) => parent.claimId)).size !== input.parents.length ||
    new Set(input.parents.map((parent) => parent.subjectId)).size !== input.parents.length
  )
    throw new PlaceInputError('Place selection must name distinct parent and source identities');
}

export function validatePlaceRetirement(input: unknown): asserts input is PlaceRetirement {
  if (!Value.Check(PlaceRetirementSchema, input)) throw new PlaceInputError('Invalid place retirement');
  const { transition, subjectId } = input;
  if (transition.kind === 'merge' && transition.successorId === subjectId)
    throw new PlaceInputError('A merge requires a distinct successor');
  if (
    transition.kind === 'split' &&
    (new Set(transition.successorIds).size !== transition.successorIds.length ||
      transition.successorIds.includes(subjectId))
  )
    throw new PlaceInputError('A split requires distinct successor identities');
}
