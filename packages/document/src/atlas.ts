// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import * as t from './schema-builders.ts';
import {
  closed,
  name,
  key,
  markerKey,
  time,
  note,
  uuid,
  sourceSchema,
  isAtlasSource,
  type AtlasSelection,
  type AtlasSource,
} from './atlas-reference.ts';
export {
  atlasDefinition,
  atlasPath,
  atlasView,
  parseAtlasLink,
  isAtlasSource,
  isAtlasReference,
  type AtlasSelection,
  type AtlasSource,
  type AtlasReference,
} from './atlas-reference.ts';

export type AtlasWindow = {
  from?: number;
  until?: number;
  branch?: string;
  spoiler?: boolean;
  chapter?: number;
  choice?: string;
};
export type AtlasBinding = AtlasWindow & { marker: string; target?: string; to?: string };
export type AtlasSheet = AtlasWindow & {
  key: string;
  title: string;
  parent?: string;
  floor?: string;
  source: AtlasSource;
  bindings: AtlasBinding[];
};
export type AtlasEvent = AtlasWindow & {
  key: string;
  title: string;
  note?: string;
  at: number;
  sheet: string;
  marker?: string;
  subjectId?: string;
};
export type AtlasDefinition = {
  format: 1;
  calendar: string;
  start: number;
  end: number;
  initial: number;
  branches: string[];
  sheets: AtlasSheet[];
  events: AtlasEvent[];
};
export type AtlasDraft = { title: string; description: string; subjectIds: string[]; definition: AtlasDefinition };
export type AtlasVisibility = 'private' | 'realm' | 'public';
export type AtlasCard = Omit<AtlasDraft, 'definition'> & {
  id: string;
  ownerId: string;
  realmId: string | null;
  visibility: AtlasVisibility;
  revision: number;
  published: number | null;
  version: number;
  retired: boolean;
  editable: boolean;
  updatedAt: string;
  source: AtlasSelection | null;
};
export type AtlasDetail = AtlasCard & {
  definition: AtlasDefinition;
  latest: number;
  history: { revision: number; title: string; createdAt: string }[];
  nextHistory: number | null;
};
export type AtlasQuery = {
  scope?: 'public' | 'mine' | 'realm';
  realmId?: string;
  q?: string;
  subjectId?: string;
  cursor?: string;
};
export type AtlasList = { items: AtlasCard[]; next: string | null; canManageRealm: boolean };
export type AtlasCommand =
  | { action: 'create'; draft: AtlasDraft; realmId?: string; source?: { id: string; revision: number } }
  | { action: 'edit'; id: string; version: number; draft: AtlasDraft }
  | { action: 'publish'; id: string; version: number; revision: number; visibility: AtlasVisibility }
  | { action: 'retire' | 'restore'; id: string; version: number };
export type AtlasResult = { id: string; revision: number; version: number };
const interval = {
  from: t.Optional(time),
  until: t.Optional(time),
  branch: t.Optional(name),
  spoiler: t.Optional(t.Boolean()),
  chapter: t.Optional(t.Integer({ minimum: 1, maximum: 1_000_000 })),
  choice: t.Optional(t.String({ minLength: 1, maxLength: 128, pattern: '\\S' })),
};
const binding = t.Object({ ...interval, marker: markerKey, target: t.Optional(key), to: t.Optional(key) }, closed);
const sheet = t.Object(
  {
    ...interval,
    key,
    title: name,
    parent: t.Optional(key),
    floor: t.Optional(name),
    source: sourceSchema,
    bindings: t.Array(binding, { maxItems: 200 }),
  },
  closed,
);
const event = t.Object(
  {
    ...interval,
    key,
    title: name,
    note: t.Optional(note),
    at: time,
    sheet: key,
    marker: t.Optional(markerKey),
    subjectId: t.Optional(uuid),
  },
  closed,
);
export const atlasSchema = t.Object(
  {
    format: t.Literal(1),
    calendar: name,
    start: time,
    end: time,
    initial: time,
    branches: t.Array(name, { maxItems: 12, uniqueItems: true }),
    sheets: t.Array(sheet, { minItems: 1, maxItems: 64 }),
    events: t.Array(event, { maxItems: 256 }),
  },
  closed,
);
export const atlasDefinitionBytes = 256 * 1024;
export const explorationBytes = 192 * 1024;
function within(value: unknown, limit: number) {
  try {
    const json = JSON.stringify(value, (_, item: unknown) => {
      if (typeof item === 'string' && (!item.isWellFormed() || item.includes('\0'))) throw new Error('Invalid text');
      return item;
    });
    return new TextEncoder().encode(json).byteLength <= limit;
  } catch {
    return false;
  }
}

/** A parent is structural. A portal may return to a previously visited map. */
export function isAtlasDefinition(value: unknown): value is AtlasDefinition {
  if (!Check(atlasSchema, value) || !within(value, atlasDefinitionBytes)) return false;
  const { start, end, initial, branches, sheets, events } = value as AtlasDefinition;
  const trees = new Map(sheets.map((s) => [s.key, s]));
  const names = new Set(branches.map((b) => b.normalize().trim()));
  if (
    initial < start ||
    initial > end ||
    names.size !== branches.length ||
    trees.size !== sheets.length ||
    sheets[0]?.parent !== undefined
  )
    return false;
  const inWindow = ({ from = start, until = end, branch }: AtlasWindow) =>
    from >= start && from <= until && until <= end && (branch === undefined || branches.includes(branch));
  for (const item of sheets) {
    if (!inWindow(item) || new Set(item.bindings.map((b) => b.marker)).size !== item.bindings.length) return false;
    if (item.bindings.some((b) => !inWindow(b) || (b.to !== undefined && !trees.has(b.to)))) return false;
    let parent = item.parent;
    for (let depth = 1; parent !== undefined; depth++) {
      const next = trees.get(parent);
      if (!next || depth >= 8) return false;
      parent = next.parent;
    }
  }
  return (
    new Set(events.map((e) => e.key)).size === events.length &&
    events.every((e) => inWindow(e) && trees.has(e.sheet) && e.at >= (e.from ?? start) && e.at <= (e.until ?? end))
  );
}

/** A shared objective is opt-in. Map-local keys, including separators, otherwise remain independent. */
export function atlasTarget(sheet: string, marker: string, binding?: AtlasBinding): string {
  return binding?.target ? 'shared:' + binding.target : JSON.stringify([sheet, marker]);
}

export type ExplorationTarget = { target: string; visited: boolean; note: string };
export type ExplorationRun = {
  atlasId: string;
  id: string;
  label: string;
  gameVersion: string;
  mod: string;
  save: string;
  profile: string;
  targets: ExplorationTarget[];
};
export type Exploration = { runs: ExplorationRun[] };
const label = t.String({ maxLength: 100 });
const target = t.Object({ target: t.String({ minLength: 1, maxLength: 512 }), visited: t.Boolean(), note }, closed);
const run = t.Object(
  {
    atlasId: t.String({ minLength: 1, maxLength: 1024 }),
    id: t.Union([uuid, t.Literal('default')]),
    label,
    gameVersion: label,
    mod: label,
    save: label,
    profile: label,
    targets: t.Array(target, { maxItems: 12800 }),
  },
  closed,
);
export const explorationSchema = t.Object({ runs: t.Array(run, { maxItems: 128 }) }, closed);

export function explorationPost(atlasId: string): AtlasSource | null {
  if (!atlasId.startsWith('post:')) return null;
  try {
    const fields: unknown = JSON.parse(atlasId.slice(5));
    if (!Array.isArray(fields) || fields.length !== 3 || 'post:' + JSON.stringify(fields) !== atlasId) return null;
    const [postId, revisionId, occurrenceId] = fields;
    const source = { postId, revisionId, occurrenceId };
    return isAtlasSource(source) ? source : null;
  } catch {
    return null;
  }
}
export function isExploration(value: unknown): value is Exploration {
  if (!within(value, explorationBytes) || !Check(explorationSchema, value)) return false;
  const { runs } = value as Exploration;
  const unique = new Set<string>();
  for (const row of runs) {
    const key = JSON.stringify([row.atlasId, row.id]);
    if (unique.has(key) || (!Check(uuid, row.atlasId) && !explorationPost(row.atlasId))) return false;
    unique.add(key);
    if (
      new Set(row.targets.map((i) => i.target)).size !== row.targets.length ||
      row.targets.some((i) => !i.visited && !i.note)
    )
      return false;
  }
  return true;
}
