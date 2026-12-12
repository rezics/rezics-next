// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import * as t from './schema-builders.ts';

export const atlasDefinition = 'rezics.atlas';
export type AtlasSource = { postId: string; revisionId: string; occurrenceId: string };
export type AtlasSelection = { id: string; revision?: number };
export type AtlasReference = AtlasSelection & {
  sheet?: string;
  at?: number;
  branch?: string;
  layers?: string[];
  marker?: string;
  note?: string;
};
export const closed = { additionalProperties: false } as const;
export const uuid = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
export const key = t.String({ pattern: '^[A-Za-z0-9_-]{1,64}$' });
export const markerKey = t.String({ minLength: 1, maxLength: 64 });
export const time = t.Integer({ minimum: -1_000_000_000, maximum: 1_000_000_000 });
export const name = t.String({ minLength: 1, maxLength: 100, pattern: '\\S' });
export const note = t.String({ maxLength: 500 });
export const sourceSchema = t.Object(
  { postId: uuid, revisionId: uuid, occurrenceId: t.String({ minLength: 1, maxLength: 256 }) },
  closed,
);

const referenceSchema = t.Object(
  {
    id: uuid,
    revision: t.Optional(t.Integer({ minimum: 1, maximum: 2147483647 })),
    sheet: t.Optional(key),
    at: t.Optional(time),
    branch: t.Optional(name),
    layers: t.Optional(t.Array(markerKey, { maxItems: 20, uniqueItems: true })),
    marker: t.Optional(markerKey),
    note: t.Optional(note),
  },
  closed,
);

export function isAtlasSource(input: unknown): input is AtlasSource {
  return Check(sourceSchema, input);
}
export function isAtlasReference(input: unknown): input is AtlasReference {
  if (!Check(referenceSchema, input)) return false;
  const ref = input as AtlasReference;
  // A marker and a set of layer keys have meaning only within the selected sheet.
  return !!ref.sheet || (ref.marker === undefined && ref.layers === undefined);
}

/** Shared addresses describe the view. Post annotations, revealed layers and private playthroughs never travel. */
export function atlasPath(locale: string, ref: AtlasReference): string {
  if (!/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(locale) || !isAtlasReference(ref))
    throw new Error('Invalid atlas address');
  const query = new URLSearchParams();
  for (const field of ['revision', 'sheet', 'at', 'branch', 'marker'] as const) {
    const value = ref[field];
    if (value !== undefined) query.set(field, String(value));
  }
  if (ref.layers !== undefined) query.set('layers', JSON.stringify(ref.layers));
  return '/' + locale + '/atlases/' + ref.id + (query.size ? '?' + query.toString() : '');
}

export function atlasView(id: string, input: Readonly<Record<string, unknown>>): AtlasReference | null {
  const ref: Record<string, unknown> = { id };
  for (const field of ['sheet', 'branch', 'marker'] as const) {
    if (input[field] !== undefined) ref[field] = input[field];
  }
  for (const field of ['revision', 'at'] as const) {
    const raw = input[field];
    if (raw === undefined) continue;
    if (typeof raw !== 'string' || !/^(?:0|-?[1-9]\d{0,9})$/.test(raw)) return null;
    ref[field] = Number(raw);
  }
  if (input.layers !== undefined) {
    if (typeof input.layers !== 'string' || input.layers.length > 8192) return null;
    try {
      ref.layers = JSON.parse(input.layers);
    } catch {
      return null;
    }
  }
  return isAtlasReference(ref) ? ref : null;
}

export function parseAtlasLink(input: string, origin: string): AtlasReference | null {
  if (input.length > 32768) return null;
  try {
    const url = new URL(input.trim(), origin);
    if (url.username || url.password || url.hash || (url.origin !== origin && url.origin !== 'https://rezics.com'))
      return null;
    const id = url.pathname.match(/^\/(?:[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*\/)?atlases\/([^/]+)\/?$/)?.[1];
    if (!id) return null;
    const params: Record<string, string> = Object.create(null);
    for (const [field, value] of url.searchParams) {
      if (!['revision', 'sheet', 'at', 'branch', 'marker', 'layers'].includes(field) || Object.hasOwn(params, field))
        return null;
      params[field] = value;
    }
    return atlasView(id, params);
  } catch {
    return null;
  }
}
