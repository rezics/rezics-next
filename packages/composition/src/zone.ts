// SPDX-License-Identifier: Apache-2.0
import type {
  CompositionDocument,
  CompositionRegistry,
  CompositionViolation,
  CompositionViolationCode,
} from './registry.ts';
import { PROFILE_ROUTE_MAX_LENGTH, PROFILE_ROUTE_PATTERN } from './profile.ts';
import { PLAIN_TEXT } from './string-patterns.ts';
import { validateComposition } from './validate.ts';
import { walkStructuralContent } from './reads.ts';

import { ZONE_IMAGE_PURPOSES } from './zone-media.ts';
import { UI_LOCALES, type ZoneLanguage } from './zone-language.ts';
export { UI_LOCALES, pickZoneName, type ZoneLanguage } from './zone-language.ts';

export const MAX_ZONE_PAGES = 16;
export const MAX_ZONE_PAGE_ALIASES = 16;
export const ZONE_PAGE_ID_PATTERN = '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\\s\\S])';
export const ZONE_ROUTE_MAX_LENGTH = PROFILE_ROUTE_MAX_LENGTH - 1;
export const ZONE_ROUTE_PATTERN = `^(?!subjects(?:/|$))${PROFILE_ROUTE_PATTERN.slice(2)}`;
export const MAX_ZONE_SCOPE = 16;
export const ZONE_HEADER_MODES = ['replace', 'auto-hide'] as const;
export type ZoneHeaderMode = (typeof ZONE_HEADER_MODES)[number];
export const DEFAULT_ZONE_HEADER_MODE: ZoneHeaderMode = 'replace';
export { ZONE_IMAGE_PURPOSES };
export type ZoneImagePurpose = (typeof ZONE_IMAGE_PURPOSES)[number];
export type ZoneImage = { id: string; format: 'webp' | 'avif'; width: number; height: number };

export function isZoneImagePurpose(value: unknown): value is ZoneImagePurpose {
  return ZONE_IMAGE_PURPOSES.some((purpose) => purpose === value);
}

export function isZoneHeaderMode(value: unknown): value is ZoneHeaderMode {
  return ZONE_HEADER_MODES.some((mode) => mode === value);
}
export const MAX_ZONE_INTRODUCTION_LENGTH = 280;
export const MAX_ZONE_DIRECTORY_SECTIONS = 3;

/** Page identity is local to a Zone. Only the primary route appears in navigation. */
export type ZonePage = { id: string; route: string; aliases?: string[]; document: CompositionDocument };

export function isZoneRoute(value: unknown): value is string {
  return typeof value === 'string' && value.length <= ZONE_ROUTE_MAX_LENGTH && ROUTE.test(value);
}

export function zonePageIndex(pages: readonly ZonePage[], path: string): number {
  return pages.findIndex((page) => page.route === path || page.aliases?.includes(path));
}

export type ZoneStarter = {
  labels: Record<(typeof UI_LOCALES)[number], string>;
  pages: ZonePage[];
  scope: string[];
  sidebar?: boolean;
};

/** Zone settings and authored pages share one versioned configuration. */
export type ZoneConfiguration = Omit<ZoneStarter, 'labels'> & {
  labels: Partial<Record<ZoneLanguage, string>>;
  primaryLanguage: ZoneLanguage;
  headerMode?: ZoneHeaderMode;
  avatarMediaId?: string;
  headerArtworkMediaId?: string;
  introductions?: Partial<Record<ZoneLanguage, string>>;
};

export function validateZoneConfiguration(
  registry: CompositionRegistry,
  value: unknown,
  options: { filters: ReadonlySet<string>; mountCount?: number },
): CompositionViolation[] {
  return validateZoneEnvelope(registry, value, options, true);
}

const REQUIRED_KEYS = ['labels', 'pages', 'scope'];
const STARTER_KEYS = new Set([...REQUIRED_KEYS, 'sidebar']);
const zoneImageFields = ['avatarMediaId', 'headerArtworkMediaId'] as const;
const SAVED_KEYS = new Set([...STARTER_KEYS, 'primaryLanguage', 'headerMode', 'introductions', ...zoneImageFields]);
const LOCALE_KEYS = new Set<string>(UI_LOCALES);
const MEDIA_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?![\s\S])/u;
const ROUTE = new RegExp(ZONE_ROUTE_PATTERN, 'u');
const PAGE_ID = new RegExp(ZONE_PAGE_ID_PATTERN, 'u');
const PAGE_KEYS = new Set(['id', 'route', 'aliases', 'document']);
const PRIORITY: Record<CompositionViolationCode, number> = {
  limit: 4,
  unsafe: 3,
  duplicate: 2,
  unknown_type: 2,
  invalid: 1,
};

type Add = (pointer: string, code: CompositionViolationCode) => void;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function token(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}

function join(pointer: string, segment: string | number): string {
  return `${pointer}/${typeof segment === 'number' ? segment : token(segment)}`;
}

function addViolation(
  found: Map<string, CompositionViolationCode>,
  pointer: string,
  code: CompositionViolationCode,
): void {
  const current = found.get(pointer);
  if (current === undefined || PRIORITY[code] > PRIORITY[current]) found.set(pointer, code);
}

function codePointLength(value: string): number {
  return [...value].length;
}

function finish(found: Map<string, CompositionViolationCode>): CompositionViolation[] {
  return [...found.entries()]
    .map(([pointer, code]) => ({ pointer, code }))
    .sort((left, right) => (left.pointer < right.pointer ? -1 : left.pointer > right.pointer ? 1 : 0))
    .slice(0, 64);
}

/** Checks inert Zone starter data without changing it or instantiating any Zone state. */
export function validateZoneStarter(
  registry: CompositionRegistry,
  value: unknown,
  options: { filters: ReadonlySet<string> },
): CompositionViolation[] {
  return validateZoneEnvelope(registry, value, options, false);
}

function validateZoneEnvelope(
  registry: CompositionRegistry,
  value: unknown,
  options: { filters: ReadonlySet<string>; mountCount?: number },
  saved: boolean,
): CompositionViolation[] {
  try {
    if (!isPlainObject(value)) return [{ pointer: '', code: 'invalid' }];

    const found = new Map<string, CompositionViolationCode>();
    const add: Add = (pointer, code) => addViolation(found, pointer, code);

    const allowed = saved ? SAVED_KEYS : STARTER_KEYS;
    for (const key of Object.keys(value)) {
      if (!allowed.has(key)) add(join('', key), 'invalid');
    }
    for (const key of REQUIRED_KEYS) {
      if (!Object.hasOwn(value, key)) add(join('', key), 'invalid');
    }

    if (value.sidebar !== undefined && typeof value.sidebar !== 'boolean') add('/sidebar', 'invalid');
    const pages = value.pages;
    const scope = value.scope;
    const pagesOverLimit = Array.isArray(pages) && pages.length > MAX_ZONE_PAGES;
    const scopeOverLimit = Array.isArray(scope) && scope.length > MAX_ZONE_SCOPE;
    if (pagesOverLimit) add('/pages', 'limit');
    if (scopeOverLimit) add('/scope', 'limit');

    const primary = saved ? value.primaryLanguage : undefined;
    if (saved && (typeof primary !== 'string' || !LOCALE_KEYS.has(primary))) add('/primaryLanguage', 'invalid');
    if (saved && value.headerMode !== undefined && !isZoneHeaderMode(value.headerMode)) add('/headerMode', 'invalid');
    if (saved) {
      for (const field of zoneImageFields) {
        const id = value[field];
        if (id !== undefined && (typeof id !== 'string' || !MEDIA_ID.test(id))) add(join('', field), 'invalid');
      }
    }
    if (saved && Object.hasOwn(value, 'introductions')) {
      const introductions = value.introductions;
      if (!isPlainObject(introductions)) add('/introductions', 'invalid');
      else
        for (const [locale, text] of Object.entries(introductions)) {
          const pointer = join('/introductions', locale);
          if (!LOCALE_KEYS.has(locale) || typeof text !== 'string' || !text.trim()) add(pointer, 'invalid');
          else if (!PLAIN_TEXT.test(text)) add(pointer, 'unsafe');
          else if (codePointLength(text) > MAX_ZONE_INTRODUCTION_LENGTH) add(pointer, 'limit');
        }
    }
    const labels = value.labels;
    if (!isPlainObject(labels)) {
      add('/labels', 'invalid');
    } else {
      for (const key of Object.keys(labels)) {
        if (!LOCALE_KEYS.has(key)) add(join('/labels', key), 'invalid');
      }
      for (const locale of UI_LOCALES) {
        const pointer = join('/labels', locale);
        if (!Object.hasOwn(labels, locale)) {
          if (!saved || primary === locale) add(pointer, 'invalid');
          continue;
        }
        const label = labels[locale];
        if (typeof label !== 'string') {
          add(pointer, 'invalid');
        } else if (!PLAIN_TEXT.test(label)) {
          add(pointer, 'unsafe');
        } else if ((saved ? !label.trim() : label.length === 0) || codePointLength(label) > 80) {
          add(pointer, 'invalid');
        }
      }
    }

    if (!Array.isArray(pages)) {
      add('/pages', 'invalid');
    } else if (!pagesOverLimit) {
      const ids = new Set<string>();
      const paths = new Set<string>();
      function claim(path: unknown, pointer: string, alias: boolean) {
        if (!isZoneRoute(path) || (alias && !path)) add(pointer, 'invalid');
        else if (paths.has(path)) add(pointer, 'duplicate');
        else paths.add(path);
      }
      let hasHome = false;
      let previousRoute: string | undefined;
      for (let index = 0; index < pages.length; index++) {
        const entry = pages[index];
        const entryPointer = join('/pages', index);
        if (!isPlainObject(entry)) {
          add(entryPointer, 'invalid');
          previousRoute = undefined;
          continue;
        }
        if (Object.keys(entry).some((key) => !PAGE_KEYS.has(key)) || !Object.hasOwn(entry, 'document')) {
          add(entryPointer, 'invalid');
          previousRoute = undefined;
          continue;
        }

        const { id, route, aliases } = entry;
        if (typeof id !== 'string' || !PAGE_ID.test(id)) add(join(entryPointer, 'id'), 'invalid');
        else if (ids.has(id)) add(join(entryPointer, 'id'), 'duplicate');
        else ids.add(id);

        claim(route, join(entryPointer, 'route'), false);
        if (route === '') hasHome = true;
        if (typeof route === 'string' && previousRoute !== undefined && route < previousRoute)
          add(join(entryPointer, 'route'), 'invalid');
        previousRoute = typeof route === 'string' ? route : undefined;

        if (aliases !== undefined) {
          const pointer = join(entryPointer, 'aliases');
          if (!Array.isArray(aliases)) add(pointer, 'invalid');
          else if (aliases.length > MAX_ZONE_PAGE_ALIASES) add(pointer, 'limit');
          else for (let i = 0; i < aliases.length; i++) claim(aliases[i], join(pointer, i), true);
        }

        const documentPointer = join(entryPointer, 'document');
        let documentViolations: CompositionViolation[];
        try {
          documentViolations = validateComposition(registry, entry.document);
        } catch {
          add(documentPointer, 'invalid');
          continue;
        }
        for (const violation of documentViolations) {
          const pointer = violation.pointer === '' ? documentPointer : `${documentPointer}${violation.pointer}`;
          add(pointer, violation.code);
        }
        if (!documentViolations.length) {
          const { content } = entry.document as CompositionDocument;
          for (const { type, props } of walkStructuralContent(registry, content)) {
            if (type !== 'EventTimeline') continue;
            if (props.source === 'scope' && (!Array.isArray(scope) || !scope.length)) add('/scope', 'invalid');
            if (props.source === 'collection' && options.mountCount !== 1) add(documentPointer, 'invalid');
          }
        }
      }
      if (!hasHome) add('/pages', 'invalid');
    }

    if (!Array.isArray(scope)) {
      add('/scope', 'invalid');
    } else if (!scopeOverLimit) {
      const seen = new Set<string>();
      for (let index = 0; index < scope.length; index++) {
        const id = scope[index];
        const pointer = join('/scope', index);
        if (typeof id !== 'string' || !options.filters.has(id)) {
          add(pointer, 'invalid');
          continue;
        }
        if (seen.has(id)) add(pointer, 'duplicate');
        else seen.add(id);
      }
    }

    return finish(found);
  } catch {
    // Parsed JSON and a release-owned registry/filter set should not reach this path.
    return [{ pointer: '', code: 'invalid' }];
  }
}
