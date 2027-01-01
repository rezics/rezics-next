import { forwardCreditReturn } from './forward-credit-return';
import {
  bookContentsChaptersFragment,
  bookContentsFragment,
  chapterRecordFragment,
  editionReadingFragment,
} from '../../books/reader/book-link';
import { characterReturn, gameItemReturn } from '../catalogue/game-content-visit';
import { stepAt } from '../../subject/step-locator';
import { arcReturn } from '../catalogue/story-arc-reader/navigation';
import { encyclopediaFieldForFragment } from '../catalogue/encyclopedia-sections';
import { questionListReturn } from '../../threads/publication-return';
import { subjectReplyStatus } from '../../threads/subject-discussion-selection';
import { realmReadingReturn } from '../../community/realm-reading-return';
import { subjectHref } from '../../subject/subject-href';
import { CAST_PROPERTIES } from '../../subject/cast';
import { sharedCollectionMemberReturn } from '../../subject/collection-return';
import { savedQueryReturnTo as savedQueryDirectoryReturn } from '../../library/collections/editor/saved-query-management/return-to';
import { realmCatalogueReturnHref } from '../../search/realm-catalogue-handoff';
import { PAGE_GLOBAL_CONTEXT, isView, parseSubjectReviewQuery } from '@rezics/composition';
import { copiesAddress } from '../../library/copies-query';
import { parseZoneVisit, zoneSubjectVisitReturn, zoneVisitReturn as parseZoneVisitReturn } from '../../zones/visit';
import { readVideoLink } from '../../video/links';
import { releaseVisitReturn as parseReleaseVisitReturn } from '../catalogue/release-fidelity/navigation';
import { creditReturn as parseCreditReturn } from '../catalogue/credit-inspection/navigation';
import {
  workFranchiseFragment as makeWorkFranchiseFragment,
  workFranchiseReturn as parseWorkFranchiseReturn,
} from '../catalogue/work-franchise-reading/navigation';
import { mangaOccurrenceFromFragment as parseMangaOccurrenceFromFragment } from '../catalogue/manga-reader/navigation';
import {
  gameClassificationReturn as parseGameClassificationReturn,
  gameClassificationReturnLimit,
} from '../catalogue/game-current-visit-descriptor';
import type { WorkFranchiseReturn } from './semantic-render-port';
import { parseGraphPublicVisit, subjectDestination } from './graph-browser/public-address';
import { subjectReturnPathAllowed } from './subject-return-path';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const galleryFragment = new RegExp('^#media-' + uuid + '$', 'i');

/** A return can repeat an authored link. It never reads a player or a private Library position. */
function mediaFragment(subject: string, view: string | undefined, hash: string) {
  if (!view && hash.startsWith('#video?')) return readVideoLink(subject, hash) !== null;
  return (!view || view === 'gallery') && galleryFragment.test(hash);
}

const musicContextDestination = new RegExp(
  `^/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)/subjects/${uuid}/[^/?#]+/music-context$`,
);
const realmDestination = new RegExp(`^/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)/realms/${uuid}$`);
const copiesDestination = new RegExp(`^/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)/library/copies$`);
const importDestination = /^\/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)\/library\/import-vndb$/;
const characterPersonDestination = /^\/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)\/search\/characters$/;
const returnAddressCap = 32768;
const literaryHistoryLimit = 8;
const collectionDestination = new RegExp(`^/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)/collections/${uuid}$`);
const discussionRowFragment = new RegExp(`^#subject-(?:question|opening|replies)-${uuid}$`);
const subjectCommunityFragment = /^#subject-community-[A-Za-z0-9_-]{1,64}$/u;
const personBiographyWindows = ['biography', 'occupations', 'languages', 'affiliations'] as const;
export { bookContentsChaptersFragment };

export type PersonBiographyReturn = {
  context: string;
  field: string;
  assertion?: string;
  window: (typeof personBiographyWindows)[number];
};

/** A Person correction return names only its current Context, field, assertion and section. */
export function personBiographyReturn(hash: string): PersonBiographyReturn | undefined {
  if (!hash.startsWith('#person-biography?') || hash.length > 1024) return;
  const params = new URLSearchParams(hash.slice('#person-biography?'.length));
  const keys = [...params.keys()];
  const context = params.get('context');
  const field = params.get('field');
  const assertion = params.get('assertion');
  const window = params.get('window');
  if (
    new Set(keys).size !== keys.length ||
    keys.some((key) => !['context', 'field', 'assertion', 'window'].includes(key)) ||
    !context ||
    !new RegExp(`^${uuid}$`, 'i').test(context) ||
    !field ||
    field.length > 256 ||
    /[\s\u0000-\u001f\u007f]/u.test(field) ||
    (assertion !== null && !new RegExp(`^${uuid}$`, 'i').test(assertion)) ||
    !personBiographyWindows.includes(window as (typeof personBiographyWindows)[number])
  )
    return;
  return {
    context,
    field,
    ...(assertion ? { assertion } : {}),
    window: window as PersonBiographyReturn['window'],
  };
}

export function personBiographyReturnFragment(value: PersonBiographyReturn): string {
  const params = new URLSearchParams({
    context: value.context,
    field: value.field,
    window: value.window,
    ...(value.assertion ? { assertion: value.assertion } : {}),
  });
  return `#person-biography?${params}`;
}

function validLiteraryHistory(value: string): boolean {
  if (value.length > returnAddressCap) return false;
  try {
    const history: unknown = JSON.parse(value);
    return (
      Array.isArray(history) &&
      history.length <= literaryHistoryLimit &&
      history.every((entry) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false;
        const item = entry as Record<string, unknown>;
        return (
          Object.keys(item).every((key) =>
            ['view', 'node', 'cursor', 'streamProperty', 'streamDirection', 'focus'].includes(key),
          ) &&
          (item.view === 'overview' || item.view === 'contents' || item.view === 'editions') &&
          (item.node === undefined || (typeof item.node === 'string' && /^[A-Za-z0-9_-]{1,64}$/u.test(item.node))) &&
          (item.cursor === undefined ||
            (item.node !== undefined &&
              typeof item.cursor === 'string' &&
              item.cursor.length > 0 &&
              item.cursor.length <= 8192 &&
              !/[\u0000-\u001f\u007f]/u.test(item.cursor))) &&
          ((item.streamProperty === undefined && item.streamDirection === undefined) ||
            (item.node !== undefined &&
              typeof item.streamProperty === 'string' &&
              !!item.streamProperty.trim() &&
              item.streamProperty.length <= 256 &&
              !/[\u0000-\u001f\u007f]/u.test(item.streamProperty) &&
              (item.streamDirection === 'forward' || item.streamDirection === 'inverse'))) &&
          (item.view !== 'overview' ||
            (item.cursor === undefined &&
              ((item.node === undefined && item.streamProperty === undefined && item.streamDirection === undefined) ||
                (item.node !== undefined &&
                  item.streamProperty !== undefined &&
                  item.streamDirection !== undefined)))) &&
          (item.focus === undefined ||
            (typeof item.focus === 'string' && /^[A-Za-z0-9:._~-]{1,256}$/u.test(item.focus)))
        );
      })
    );
  } catch {
    return false;
  }
}

export type WorkTagReturn = {
  statement: string;
  property: string;
  spoiler: 0 | 1 | 2;
  /** Null names the first native window. Omission targets the supplied summary. */
  window?: string | null;
};

export type OrganizationHistoryVisitReturn = {
  holder: string;
  context: string;
  locale: string;
  realm?: string;
  property: string;
  candidate: string;
  revision: number;
  release: string;
  focus: 'keyboard' | 'pointer';
};

/** A current Organization assertion locator; it carries no retained reading or disclosure authority. */
export function organizationHistoryVisitReturn(fragment: string): OrganizationHistoryVisitReturn | undefined {
  if (!fragment.startsWith('#organization-history?') || fragment.length > 2048) return;
  const params = new URLSearchParams(fragment.slice('#organization-history?'.length));
  const keys = [...params.keys()];
  if (
    (keys.length !== 8 && keys.length !== 9) ||
    new Set(keys).size !== keys.length ||
    keys.some(
      (key) =>
        !['holder', 'context', 'locale', 'realm', 'property', 'candidate', 'revision', 'release', 'focus'].includes(
          key,
        ),
    )
  )
    return;
  const holder = params.get('holder');
  const context = params.get('context');
  const locale = params.get('locale');
  const realm = params.get('realm');
  const property = params.get('property');
  const candidate = params.get('candidate');
  const revision = params.get('revision');
  const release = params.get('release');
  const focus = params.get('focus');
  if (
    !holder ||
    !new RegExp(`^${uuid}$`, 'i').test(holder) ||
    !context ||
    !new RegExp(`^${uuid}$`, 'i').test(context) ||
    !locale ||
    !/^(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)$/u.test(locale) ||
    (realm !== null && !new RegExp(`^${uuid}$`, 'i').test(realm)) ||
    !property ||
    !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/u.test(property) ||
    !candidate ||
    !new RegExp(`^${uuid}$`, 'i').test(candidate) ||
    !revision ||
    !/^[1-9][0-9]{0,8}$/u.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    !release ||
    !/^[A-Za-z0-9:_./-]{1,128}$/u.test(release) ||
    (focus !== 'keyboard' && focus !== 'pointer')
  )
    return;
  return {
    holder,
    context,
    locale,
    ...(realm ? { realm } : {}),
    property,
    candidate,
    revision: Number(revision),
    release,
    focus,
  };
}

export function organizationHistoryVisitReturnFragment(value: OrganizationHistoryVisitReturn): string {
  const fragment = `#organization-history?${new URLSearchParams({
    holder: value.holder,
    context: value.context,
    locale: value.locale,
    ...(value.realm ? { realm: value.realm } : {}),
    property: value.property,
    candidate: value.candidate,
    revision: String(value.revision),
    release: value.release,
    focus: value.focus,
  })}`;
  return organizationHistoryVisitReturn(fragment) ? fragment : '#connections';
}

/** A focus locator for one admitted assertion, never a label, weight, grant or disclosure override. */
export function workTagReturn(hash: string): WorkTagReturn | undefined {
  if (!hash.startsWith('#work-tags?') || hash.length > 14336) return;
  const params = new URLSearchParams(hash.slice('#work-tags?'.length));
  const keys = [...params.keys()];
  if (
    new Set(keys).size !== keys.length ||
    keys.some((key) => !['statement', 'property', 'spoiler', 'window'].includes(key))
  )
    return;
  const statement = params.get('statement');
  const property = params.get('property');
  const spoiler = params.get('spoiler');
  const cursor = params.get('window');
  if (
    (cursor !== null && (cursor.length > 4096 || /[\u0000-\u001f\u007f]/u.test(cursor))) ||
    !statement ||
    !new RegExp(`^${uuid}$`, 'i').test(statement) ||
    !property ||
    property.length > 128 ||
    /[\s\u0000-\u001f\u007f]/u.test(property) ||
    (spoiler !== '0' && spoiler !== '1' && spoiler !== '2')
  )
    return;
  return {
    statement,
    property,
    spoiler: Number(spoiler) as 0 | 1 | 2,
    ...(cursor !== null && { window: cursor || null }),
  };
}

export function workTagReturnFragment(value: WorkTagReturn): string {
  const { window, ...selection } = value;
  const params = new URLSearchParams({ ...selection, spoiler: String(value.spoiler) });
  if (window !== undefined) params.set('window', window ?? '');
  const hash = `#work-tags?${params}`;
  return workTagReturn(hash) ? hash : '#work-tags';
}

/** Preserve the supported source address, including its opaque native window, in the existing visit facility. */
export function workTagReturnHref(
  currentHref: string | undefined,
  fallbackHref: string,
  locale: string,
  selection?: WorkTagReturn,
): string {
  const fallback = subjectVisitReturn(`${fallbackHref.split('#')[0]}#work-tags`, locale);
  if (!fallback) return fallbackHref;
  const accepted = subjectVisitReturn(currentHref, locale);
  const base = new URL(fallback, 'https://rezics.invalid');
  const source = accepted ? new URL(accepted, base) : base;
  const expectedSubject = base.pathname.split('/')[3];
  const actualSubject = source.pathname.split('/')[3];
  const path = subjectDestination.exec(source.pathname);
  if (!path || actualSubject !== expectedSubject) return fallback;
  source.hash = selection ? workTagReturnFragment(selection) : '#work-tags';
  return subjectVisitReturn(`${source.pathname}${source.search}${source.hash}`, locale) ?? fallback;
}

/** Preserve the actual supported work region through the same validators used by destination routes. */
export function workFranchiseReturnHref(
  currentHref: string | undefined,
  fallbackHref: string,
  locale: string,
  selection?: WorkFranchiseReturn,
): string {
  const fallback = subjectVisitReturn(`${fallbackHref.split('#')[0]}#work-franchise`, locale);
  if (!fallback) return fallbackHref;
  const base = new URL(fallback, 'https://rezics.invalid');
  const accepted = subjectVisitReturn(currentHref, locale);
  const source = accepted ? new URL(accepted, base) : base;
  if (!subjectDestination.test(source.pathname) || source.pathname.split('/')[3] !== base.pathname.split('/')[3])
    return fallback;
  source.hash = selection ? makeWorkFranchiseFragment(selection) : '#work-franchise';
  return subjectVisitReturn(`${source.pathname}${source.search}${source.hash}`, locale) ?? fallback;
}

/** Restart the selected current reader without transplanting the retired native continuation. */
export function workFranchiseRestartHref(href: string, locale: string): string {
  const accepted = subjectVisitReturn(href, locale);
  if (!accepted) return href;
  const url = new URL(accepted, 'https://rezics.invalid');
  url.searchParams.delete('cursor');
  url.hash = '#work-franchise';
  return subjectVisitReturn(`${url.pathname}${url.search}${url.hash}`, locale) ?? href;
}

/** Concept work-tag journeys share Subject visit validation; graph-only origins keep their separate contract. */
export function workTagOriginatingReturn(value: unknown, locale?: string): string | undefined {
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted) return;
  const url = new URL(accepted, 'https://rezics.invalid');
  if (!subjectDestination.test(url.pathname)) return;
  if (url.hash !== '#work-tags' && !workTagReturn(url.hash)) return;
  return accepted;
}

export type ConnectionReturnWindow = {
  stream: string;
  cursor?: string;
  reading?: string;
  focus?: string;
  holder?: string;
  control?: 'browse' | 'evidence';
  history?: { cursor?: string; reading: string; page: number }[];
  index?: number;
};

export type WorkCastVisitReturn = {
  context: string;
  node: string;
  presentation: 'character' | 'credit-order';
  statement?: string;
  character?: string;
  /** Bounded opaque page addresses before the selected page; payloads are always re-read. */
  history?: (string | null)[];
};

/** A work-cast return selects one current row and a bounded stream address, never its old payload. */
export function workCastVisitReturn(fragment: string): WorkCastVisitReturn | undefined {
  if (!fragment.startsWith('#work-cast?') || fragment.length > 32768) return;
  const params = new URLSearchParams(fragment.slice('#work-cast?'.length));
  const keys = [...params.keys()];
  if (
    keys.length < 3 ||
    keys.length > 6 ||
    new Set(keys).size !== keys.length ||
    keys.some((key) => !['context', 'node', 'presentation', 'statement', 'character', 'history'].includes(key))
  )
    return;
  const context = params.get('context');
  const node = params.get('node');
  const presentation = params.get('presentation');
  const statement = params.get('statement');
  const character = params.get('character');
  const serializedHistory = params.get('history');
  let history: (string | null)[] | undefined;
  if (serializedHistory !== null) {
    if (serializedHistory.length > 16000) return;
    try {
      const parsed: unknown = JSON.parse(serializedHistory);
      if (
        !Array.isArray(parsed) ||
        parsed.length > 16 ||
        parsed.some(
          (cursor) =>
            cursor !== null &&
            (typeof cursor !== 'string' || cursor.length > 4096 || /[\u0000-\u001f\u007f]/u.test(cursor)),
        )
      )
        return;
      history = parsed as (string | null)[];
    } catch {
      return;
    }
  }
  if (
    !context ||
    !new RegExp(`^${uuid}$`, 'i').test(context) ||
    !node ||
    !/^[A-Za-z0-9_-]{1,64}$/u.test(node) ||
    (presentation !== 'character' && presentation !== 'credit-order') ||
    (statement !== null && !new RegExp(`^${uuid}$`, 'i').test(statement)) ||
    (character !== null && !new RegExp(`^${uuid}$`, 'i').test(character)) ||
    (character !== null && statement === null)
  )
    return;
  return {
    context,
    node,
    presentation,
    ...(statement ? { statement } : {}),
    ...(character ? { character } : {}),
    ...(history !== undefined ? { history } : {}),
  };
}

export function workCastVisitReturnFragment(value: WorkCastVisitReturn, maxEncodedHistory = 16000): string {
  const history = value.history ? [...value.history].slice(-16) : undefined;
  const historyBudget = Math.max(0, Math.min(16000, Math.floor(maxEncodedHistory)));
  while (history && history.length && encodeURIComponent(JSON.stringify(history)).length > historyBudget)
    history.shift();
  const retainedHistory =
    history && encodeURIComponent(JSON.stringify(history)).length <= historyBudget ? history : undefined;
  const params = new URLSearchParams({
    context: value.context,
    node: value.node,
    presentation: value.presentation,
    ...(value.statement ? { statement: value.statement } : {}),
    ...(value.character ? { character: value.character } : {}),
    ...(retainedHistory !== undefined ? { history: JSON.stringify(retainedHistory) } : {}),
  });
  const fragment = `#work-cast?${params}`;
  return workCastVisitReturn(fragment) ? fragment : '#work-cast';
}

/** The released Character streams keep their existing native section owner on return. */
export function connectionReturnGroup(window: ConnectionReturnWindow): 'relations' | 'characters' | 'credits' {
  if (window.stream === 'in:schema:character') return 'characters';
  if (CAST_PROPERTIES.some((property) => window.stream === `in:${property}:qualified`)) return 'credits';
  return 'relations';
}

export type SummaryReadingReturn = {
  candidateId: string;
  documentId: string;
  digest: string;
  language: string;
  locale: string;
  context?: string;
  realm?: string;
  release?: string;
  subjectRelease?: string;
  source?: string;
  expanded?: boolean;
  focus?: 'reading' | 'evidence';
};

const boundedToken = (value: string, max: number) =>
  value.length > 0 && value.length <= max && !/[\u0000-\u0020\u007f]/u.test(value);

/** A bounded locator for one public synopsis view; it contains no body, credentials, or editor state. */
export function summaryReadingReturn(hash: string): SummaryReadingReturn | undefined {
  if (!hash.startsWith('#subject-summary-reading?') || hash.length > 2048) return;
  const params = new URLSearchParams(hash.slice('#subject-summary-reading?'.length));
  const allowed = new Set([
    'candidate',
    'document',
    'digest',
    'language',
    'locale',
    'context',
    'realm',
    'release',
    'subjectRelease',
    'source',
    'expanded',
    'focus',
  ]);
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => !allowed.has(key))) return;
  const candidateId = params.get('candidate');
  const documentId = params.get('document');
  const digest = params.get('digest');
  const language = params.get('language');
  const locale = params.get('locale');
  const context = params.get('context');
  const realm = params.get('realm');
  const release = params.get('release');
  const subjectRelease = params.get('subjectRelease');
  const source = params.get('source');
  const expanded = params.get('expanded');
  const focus = params.get('focus');
  if (
    !candidateId ||
    !boundedToken(candidateId, 128) ||
    !documentId ||
    !boundedToken(documentId, 128) ||
    !digest ||
    !boundedToken(digest, 128) ||
    !language ||
    !boundedToken(language, 35) ||
    !/^([A-Za-z]{2,8})(-[A-Za-z0-9]{1,8})*$/u.test(language) ||
    !locale ||
    !boundedToken(locale, 35) ||
    (context !== null && !boundedToken(context, 128)) ||
    (realm !== null && !boundedToken(realm, 128)) ||
    (release !== null && !boundedToken(release, 128)) ||
    (subjectRelease !== null && !boundedToken(subjectRelease, 128)) ||
    (source !== null && !boundedToken(source, 128)) ||
    (expanded !== null && expanded !== '1') ||
    (focus !== null && focus !== 'reading' && focus !== 'evidence')
  )
    return;
  try {
    if (Intl.getCanonicalLocales(language).length !== 1) return;
    if (Intl.getCanonicalLocales(locale).length !== 1) return;
  } catch {
    return;
  }
  return {
    candidateId,
    documentId,
    digest,
    language,
    locale,
    ...(context ? { context } : {}),
    ...(realm ? { realm } : {}),
    ...(release ? { release } : {}),
    ...(subjectRelease ? { subjectRelease } : {}),
    ...(source ? { source } : {}),
    ...(expanded === '1' ? { expanded: true } : {}),
    ...(focus ? { focus: focus as 'reading' | 'evidence' } : {}),
  };
}

export function summaryReadingFragment(value: SummaryReadingReturn): string | undefined {
  const params = new URLSearchParams({
    candidate: value.candidateId,
    document: value.documentId,
    digest: value.digest,
    language: value.language,
    locale: value.locale,
    ...(value.context ? { context: value.context } : {}),
    ...(value.realm ? { realm: value.realm } : {}),
    ...(value.release ? { release: value.release } : {}),
    ...(value.subjectRelease ? { subjectRelease: value.subjectRelease } : {}),
    ...(value.source ? { source: value.source } : {}),
    ...(value.expanded ? { expanded: '1' } : {}),
    ...(value.focus ? { focus: value.focus } : {}),
  });
  const fragment = `#subject-summary-reading?${params}`;
  return summaryReadingReturn(fragment) ? fragment : undefined;
}

/** An opaque public locator, not rows, credentials, a reveal grant or a recursive opener. */
export function connectionReturnWindow(hash: string): ConnectionReturnWindow | undefined {
  if (!hash.startsWith('#connections?') || hash.length > 28000) return;
  const params = new URLSearchParams(hash.slice('#connections?'.length));
  const keys = [...params.keys()];
  if (
    new Set(keys).size !== keys.length ||
    keys.some((key) => !['stream', 'cursor', 'reading', 'focus', 'holder', 'control', 'history', 'index'].includes(key))
  )
    return;
  const stream = params.get('stream');
  let reading = params.get('reading');
  let cursor = params.get('cursor');
  const focus = params.get('focus');
  const holder = params.get('holder');
  const control = params.get('control');
  const rawHistory = params.get('history');
  const rawIndex = params.get('index');
  let history: ConnectionReturnWindow['history'];
  let index: number | undefined;
  if (rawHistory !== null || rawIndex !== null) {
    if (rawHistory === null || rawIndex === null || !/^(0|[1-9]\d*)$/.test(rawIndex)) return;
    try {
      const entries: unknown = JSON.parse(rawHistory);
      index = Number(rawIndex);
      if (
        !Array.isArray(entries) ||
        entries.length < 1 ||
        entries.length > 8 ||
        !Number.isSafeInteger(index) ||
        index < 0 ||
        index >= entries.length
      )
        return;
      history = [];
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') return;
        const address = entry as Record<string, unknown>;
        if (
          Object.keys(address).some((key) => !['cursor', 'reading', 'page'].includes(key)) ||
          typeof address.reading !== 'string' ||
          !/^[a-f0-9]{64}$/.test(address.reading) ||
          !Number.isSafeInteger(address.page) ||
          Number(address.page) < 1 ||
          (address.cursor !== undefined &&
            (typeof address.cursor !== 'string' ||
              !address.cursor ||
              address.cursor.length > 8192 ||
              /[\u0000-\u001f\u007f]/u.test(address.cursor)))
        )
          return;
        history.push({
          ...(address.cursor ? { cursor: address.cursor } : {}),
          reading: address.reading,
          page: Number(address.page),
        });
      }
      if (history.some((entry, entryIndex) => entryIndex > 0 && entry.page !== history![entryIndex - 1]!.page + 1))
        return;
      const current = history[index]!;
      if ((reading !== null && reading !== current.reading) || (cursor !== null && cursor !== current.cursor)) return;
      reading = current.reading;
      cursor = current.cursor ?? null;
    } catch {
      return;
    }
  } else if (rawIndex !== null) return;
  if (
    !stream ||
    !/^(in|out):[^\s\u0000-\u001f\u007f]{1,256}$/u.test(stream) ||
    (reading !== null && !/^[a-f0-9]{64}$/.test(reading)) ||
    (reading === null && (cursor !== null || focus !== null || holder !== null)) ||
    (cursor !== null && (!cursor || cursor.length > 8192 || /[\u0000-\u001f\u007f]/u.test(cursor))) ||
    (focus !== null && !new RegExp(`^${uuid}$`).test(focus)) ||
    (holder !== null && (!focus || !new RegExp(`^${uuid}$`).test(holder))) ||
    (focus !== null && !holder) ||
    (control !== null && (!focus || (control !== 'browse' && control !== 'evidence')))
  )
    return;
  return {
    stream,
    ...(reading ? { reading } : {}),
    ...(cursor ? { cursor } : {}),
    ...(focus ? { focus, holder: holder! } : {}),
    ...(control ? { control: control as 'browse' | 'evidence' } : {}),
    ...(history && index !== undefined ? { history, index } : {}),
  };
}

export function connectionWindowFragment(window: ConnectionReturnWindow): string {
  const fragment = (history?: ConnectionReturnWindow['history'], index?: number) => {
    const params = new URLSearchParams({ stream: window.stream });
    if (history && index !== undefined) {
      params.set('history', JSON.stringify(history));
      params.set('index', String(index));
    } else {
      if (window.reading) params.set('reading', window.reading);
      if (window.cursor) params.set('cursor', window.cursor);
    }
    if (window.focus && window.holder) {
      params.set('focus', window.focus);
      params.set('holder', window.holder);
      if (window.control) params.set('control', window.control);
    }
    return `#connections?${params}`;
  };
  let history = window.history
    ?.filter((entry) => Number.isSafeInteger(entry.page) && entry.page > 0)
    .map((entry) => ({ ...entry }));
  let index = window.index;
  while (history && history.length && index !== undefined) {
    const hash = fragment(history, index);
    if (connectionReturnWindow(hash)) return hash;
    if (history.length <= 1) break;
    if (index < history.length - 1) history.pop();
    else {
      history.shift();
      index--;
    }
  }
  const hash = fragment();
  return connectionReturnWindow(hash) ? hash : '#connections';
}

function collectionReturn(url: URL, locale?: string): string | undefined {
  const match = collectionDestination.exec(url.pathname);
  if (!match || (locale !== undefined && match[1] !== locale)) return undefined;
  const params = new URLSearchParams();
  const seen = new Set<string>();
  let filters = 0;
  for (const [key, value] of url.searchParams) {
    if (key === 'returnTo') {
      if (seen.has(key)) return undefined;
      seen.add(key);
      params.append(key, savedQueryDirectoryReturn(value, match[1]!));
    } else if (key === 'cursor' || key === 'layout' || key === 'type') {
      if (seen.has(key)) return undefined;
      seen.add(key);
      if (key === 'cursor' && value.length > 4096) return undefined;
      if (key === 'layout' && value !== 'grid' && value !== 'list') return undefined;
      if (key === 'type' && value.length > 128) return undefined;
      params.append(key, value);
    } else if (/^[frl]\.[a-zA-Z0-9:_.-]{1,128}$/.test(key) && value.length <= 256 && filters < 100) {
      params.append(key, value);
      filters += 1;
    }
  }
  const hash = /^#collection-member-[0-9a-f-]{36}$/i.test(url.hash) ? url.hash : '';
  const query = params.toString();
  return `${url.pathname}${query ? `?${query}` : ''}${hash}`;
}

function sourceConceptReturn(url: URL, locale?: string): string | undefined {
  const match = /^\/(en|zh-Hant|zh-Hans|ja|ko|fr|de|es)\/subjects\/([0-9a-f-]{36})\/[^/?#]+\/concepts$/i.exec(
    url.pathname,
  );
  if (!match || (locale !== undefined && match[1] !== locale)) return;
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length || keys.some((key) => key !== 'conceptVisit' && key !== 'returnTo')) return;
  const visit = url.searchParams.get('conceptVisit');
  if (visit !== null && (!/^[A-Za-z0-9_-]+$/u.test(visit) || visit.length > 8192)) return;
  const returnTo = url.searchParams.get('returnTo');
  if (
    returnTo !== null &&
    (new TextEncoder().encode(returnTo).byteLength > 2048 ||
      !returnTo.startsWith('/') ||
      returnTo.startsWith('//') ||
      returnTo.includes('\\') ||
      /[\u0000-\u001f\u007f]/u.test(returnTo) ||
      /%(?:2f|5c|25|0[0-9a-f]|1[0-9a-f]|7f)/i.test(returnTo))
  )
    return;
  if (returnTo !== null) {
    const original = new URL(returnTo, 'https://rezics.invalid');
    if (
      original.origin !== 'https://rezics.invalid' ||
      original.pathname.endsWith('/concepts') ||
      ['conceptVisit', 'via', 'returnTo'].some((key) => original.searchParams.has(key))
    )
      return;
  }
  return `${url.pathname}${url.search}`;
}

/** Credited-work returns keep the executed Character/People search URL, including repeated languages. */
function characterPersonSearchReturn(url: URL, locale?: string): string | undefined {
  const match = characterPersonDestination.exec(url.pathname);
  if (!match || (locale !== undefined && match[1] !== locale) || url.hash) return;
  const allowed = new Set(['mode', 'name', 'role', 'language', 'threshold', 'sort', 'cursor', 'kinds']);
  const keys = [...url.searchParams.keys()];
  if (keys.some((key) => !allowed.has(key))) return;
  for (const key of ['mode', 'name', 'role', 'threshold', 'sort', 'cursor'])
    if (url.searchParams.getAll(key).length > 1) return;
  if (url.searchParams.get('mode') !== 'works') return;
  const name = url.searchParams.get('name');
  const role = url.searchParams.get('role');
  const threshold = url.searchParams.get('threshold');
  const sort = url.searchParams.get('sort');
  const cursor = url.searchParams.get('cursor');
  const languages = url.searchParams.getAll('language');
  const kinds = url.searchParams.getAll('kinds');
  if (
    !name ||
    new TextEncoder().encode(name).byteLength > 512 ||
    (role !== null && !new RegExp(`^${uuid}$`, 'i').test(role)) ||
    (threshold !== null && !['0', '1', '2'].includes(threshold)) ||
    (sort !== null && !['name', 'relevance'].includes(sort)) ||
    (cursor !== null && (!cursor || cursor.length > 4864)) ||
    languages.length < 1 ||
    languages.length > 8 ||
    new Set(languages).size !== languages.length ||
    languages.some((value) => !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(value) || value.length > 35) ||
    kinds.length > 100 ||
    new Set(kinds).size !== kinds.length ||
    kinds.some((value) => !value || value.length > 128 || /[\u0000-\u001f\u007f]/u.test(value))
  )
    return;
  return `${url.pathname}${url.search}`;
}

/** A public return address may restore one admitted Subject or Collection view window. */
/** Keep one existing nested Subject return intent, but never grow an unbounded URL history. */
function subjectVisitReturnAt(value: unknown, locale: string | undefined, nested: boolean): string | undefined {
  if (typeof value !== 'string' || value.length > returnAddressCap) return;
  if (/[\\\u0000-\u001f\u007f]/u.test(value)) return;
  const realmReading = realmReadingReturn(value, locale);
  if (realmReading) return realmReading;
  const zoneReading = zoneVisitReturn(value, locale);
  if (zoneReading) return zoneReading;
  const catalogueReturn = realmCatalogueReturnHref(value, locale);
  if (catalogueReturn) return catalogueReturn;
  if (!value.startsWith('/') || value.startsWith('//')) return;
  if (!subjectReturnPathAllowed(value)) return;
  try {
    const url = new URL(value, 'https://rezics.invalid');
    const characterSearch = characterPersonSearchReturn(url, locale);
    if (url.origin === 'https://rezics.invalid' && characterSearch) return characterSearch;
    const concept = sourceConceptReturn(url, locale);
    if (url.origin === 'https://rezics.invalid' && concept) return concept;
    const importPath = importDestination.exec(url.pathname);
    if (importPath) {
      // A public work may return to the import landmark, never its private page, upload, reader or credential.
      if (
        url.origin !== 'https://rezics.invalid' ||
        (locale !== undefined && importPath[1] !== locale) ||
        url.search ||
        url.hash !== '#vndb-current-library'
      )
        return;
      return `${url.pathname}${url.hash}`;
    }
    const collection = sharedCollectionMemberReturn(url, locale) ?? collectionReturn(url, locale);
    if (collection) return collection;
    const quotation = subjectDestination.exec(url.pathname);
    if (quotation?.[2] === 'graph') {
      if (
        url.origin !== 'https://rezics.invalid' ||
        (locale !== undefined && quotation[1] !== locale) ||
        parseGraphPublicVisit(url.search, url.hash, url.pathname.split('/')[3]!, quotation[1]!, url.pathname)?.kind ===
          'invalid'
      )
        return;
      return `${url.pathname}${url.search}`;
    }
    if (quotation?.[2] === 'quotations') {
      const keys = [...url.searchParams.keys()];
      const quote = url.searchParams.get('quote');
      const context = url.searchParams.get('context');
      const marker = url.searchParams.get('quotationReturn');
      const origin = url.searchParams.get('returnTo');
      if (
        url.origin !== 'https://rezics.invalid' ||
        (locale !== undefined && quotation[1] !== locale) ||
        url.hash ||
        new Set(keys).size !== keys.length ||
        keys.some((key) => !['quote', 'context', 'quotationReturn', 'returnTo'].includes(key)) ||
        (quote !== null && !new RegExp(`^${uuid}$`, 'i').test(quote)) ||
        (context !== null && !new RegExp(`^${uuid}$`, 'i').test(context)) ||
        (marker !== null && !boundedToken(marker, 128)) ||
        (origin !== null &&
          (origin.length > 2048 ||
            !origin.startsWith('/') ||
            origin.startsWith('//') ||
            origin.includes('\\') ||
            /[\u0000-\u001f\u007f]/u.test(origin)))
      )
        return;
      return `${url.pathname}${url.search}`;
    }
    const musicContext = musicContextDestination.exec(url.pathname);
    if (musicContext) {
      const keys = [...url.searchParams.keys()];
      const stream = url.searchParams.get('stream');
      const cursor = url.searchParams.get('cursor');
      const context = url.searchParams.get('context');
      if (
        url.origin !== 'https://rezics.invalid' ||
        (locale !== undefined && musicContext[1] !== locale) ||
        url.hash ||
        new TextEncoder().encode(`${url.pathname}${url.search}`).byteLength > returnAddressCap ||
        new Set(keys).size !== keys.length ||
        keys.some((key) => key !== 'stream' && key !== 'cursor' && key !== 'context') ||
        (context !== null && !new RegExp(`^${uuid}$`, 'i').test(context)) ||
        (stream !== null && !/^[A-Za-z][A-Za-z0-9+.-]*:[^\s\u0000-\u001f\u007f]{1,128}$/u.test(stream)) ||
        (cursor !== null && (!stream || !cursor || cursor.length > 8192 || /[\u0000-\u001f\u007f]/u.test(cursor)))
      )
        return;
      return `${url.pathname}${url.search}`;
    }
    const subject = subjectDestination.exec(url.pathname);
    const realmPath = realmDestination.exec(url.pathname);
    const copiesPath = copiesDestination.exec(url.pathname);
    const match = subject ?? realmPath ?? copiesPath;
    const personBiographyPath = subject?.[2] === 'people' && personBiographyReturn(url.hash) !== undefined;
    if (
      url.origin !== 'https://rezics.invalid' ||
      !match ||
      (locale !== undefined && match[1] !== locale) ||
      (subject?.[2] !== undefined && !isView(subject[2]) && subject[2] !== 'sources' && !personBiographyPath)
    )
      return;
    if (copiesPath) {
      const keys = [...url.searchParams.keys()];
      const address = copiesAddress(Object.fromEntries(url.searchParams), copiesPath[1]!);
      if (
        url.hash ||
        new Set(keys).size !== keys.length ||
        keys.some((key) => !['subjectId', 'kind', 'status', 'cursor'].includes(key)) ||
        (url.searchParams.has('subjectId') && address.subjectId === null) ||
        address.issue
      )
        return;
      return `${url.pathname}${url.search}`;
    }
    const allowed = new Set([
      'realm',
      'board',
      'context',
      'node',
      'cursor',
      'history',
      'focus',
      'property',
      'streamProperty',
      'streamDirection',
      'screenCursor',
      'screenSelection',
      'musicReturnStream',
      'musicReturnCursor',
      'musicReturnRevision',
      'musicReturnDigest',
      'musicReturnHolder',
      'musicReturnStatement',
    ]);
    if (subject?.[2] === 'reviews' || subject?.[2] === 'discussion') {
      const sort = url.searchParams.get('sort');
      if (sort !== null && sort !== 'newest' && sort !== 'oldest') return;
      allowed.add('sort');
    }
    if (subject?.[2] === 'reviews') {
      allowed.add('q');
      allowed.add('reviewPlace');
      const place = url.searchParams.get('reviewPlace');
      if (
        place !== null &&
        (!new RegExp(`^${uuid}$`, 'i').test(place) ||
          place === PAGE_GLOBAL_CONTEXT ||
          url.searchParams.has('realm') ||
          url.searchParams.has('board'))
      )
        return;
      allowed.add('reviewTagId');
      allowed.add('ratingQuestionId');
      allowed.add('stars');
      // The enclosing catch rejects invalid or overlong operands before admitting the address.
      parseSubjectReviewQuery({
        q: url.searchParams.get('q') ?? undefined,
        reviewTagId: url.searchParams.get('reviewTagId') ?? undefined,
        ratingQuestionId: url.searchParams.get('ratingQuestionId') ?? undefined,
        stars: url.searchParams.get('stars') ?? undefined,
      });
    }
    const keys = [...url.searchParams.keys()];
    const nestedVia = url.searchParams.getAll('via');
    if (nestedVia.length) {
      if (!subject || nested || nestedVia.length !== 1 || !subjectVisitReturnAt(nestedVia[0], locale, true)) return;
      allowed.add('via');
    }
    if (keys.some((key) => !allowed.has(key)) || new Set(keys).size !== keys.length) return;
    const selectedRealm = url.searchParams.get('realm');
    const selectedBoard = url.searchParams.get('board');
    const selectedContext = url.searchParams.get('context');
    const node = url.searchParams.get('node');
    const cursor = url.searchParams.get('cursor');
    const history = url.searchParams.get('history');
    const focus = url.searchParams.get('focus');
    const property = url.searchParams.get('property');
    const streamProperty = url.searchParams.get('streamProperty');
    const streamDirection = url.searchParams.get('streamDirection');
    const screenCursor = url.searchParams.get('screenCursor');
    const screenSelection = url.searchParams.get('screenSelection');
    const musicStream = url.searchParams.get('musicReturnStream');
    const musicCursor = url.searchParams.get('musicReturnCursor');
    const musicRevision = url.searchParams.get('musicReturnRevision');
    const musicDigest = url.searchParams.get('musicReturnDigest');
    const musicHolder = url.searchParams.get('musicReturnHolder');
    const musicStatement = url.searchParams.get('musicReturnStatement');
    const musicReturn = [musicStream, musicCursor, musicRevision, musicDigest, musicHolder, musicStatement].some(
      (part) => part !== null,
    );
    const screenEntry = /^#screen-episode-entry-([0-9a-f-]{36})$/i.exec(url.hash);
    const recordingStatement = new RegExp(`^#recording-statement-${uuid}$`, 'i').test(url.hash);
    const personBiography = subject?.[2] === 'people' ? personBiographyReturn(url.hash) : undefined;
    const gameReturn = parseGameClassificationReturn(url.hash);
    const gameReturnAddress = `${url.pathname}${url.search}${url.hash}`;
    const screenReturn = screenCursor !== null || screenSelection !== null || screenEntry !== null;
    const bookChaptersReturn = subject?.[2] === 'contents' && url.hash === bookContentsChaptersFragment;
    // The native property list has no composition node. Its cursor belongs to that exact Global filter.
    const propertyWindow =
      subject?.[2] === 'relations' &&
      node === null &&
      property !== null &&
      property.length <= 128 &&
      /^[A-Za-z][A-Za-z0-9_-]*:[A-Za-z0-9_.-]+$/u.test(property) &&
      keys.every((key) => key === 'property' || key === 'cursor' || key === 'via') &&
      cursor !== null &&
      cursor.length <= 4096 &&
      !url.hash;
    const literaryPosition = url.hash === '#literary-reader' || bookChaptersReturn;
    const literaryOverviewStream =
      !!subject &&
      !subject[2] &&
      url.hash === '#literary-reader' &&
      node !== null &&
      cursor === null &&
      streamProperty !== null &&
      streamDirection !== null;
    if (
      (selectedRealm !== null && !new RegExp(`^${uuid}$`).test(selectedRealm)) ||
      (selectedBoard !== null && !new RegExp(`^${uuid}$`).test(selectedBoard)) ||
      (selectedContext !== null && (!subject || !new RegExp(`^${uuid}$`, 'i').test(selectedContext))) ||
      (personBiography !== undefined && selectedContext !== personBiography.context) ||
      (gameReturn !== undefined &&
        (gameReturnAddress.length > gameClassificationReturnLimit ||
          new TextEncoder().encode(gameReturnAddress).byteLength > gameClassificationReturnLimit ||
          encodeURIComponent(gameReturnAddress).length > gameClassificationReturnLimit ||
          !subject ||
          nested ||
          subject[2] !== undefined ||
          gameReturn.locale !== subject[1] ||
          gameReturn.source !== `${url.pathname}${url.search}` ||
          gameReturn.holder.toLowerCase() !== url.pathname.split('/')[3]?.toLowerCase() ||
          gameReturn.realm !== (selectedRealm ?? undefined) ||
          subjectVisitReturnAt(gameReturn.source, locale, true) !== `${gameReturn.source}#connections`)) ||
      (musicReturn &&
        (!subject ||
          (musicStream !== null && (!musicStream || musicStream.length > 256)) ||
          (musicStream !== null && /[\u0000-\u001f\u007f]/u.test(musicStream)) ||
          (musicCursor !== null &&
            (!musicStream ||
              !musicCursor ||
              musicCursor.length > 4096 ||
              /[\u0000-\u001f\u007f]/u.test(musicCursor))) ||
          !musicRevision ||
          !/^\d{1,16}$/u.test(musicRevision) ||
          !Number.isSafeInteger(Number(musicRevision)) ||
          !musicDigest ||
          !boundedToken(musicDigest, 128) ||
          (musicHolder === null) !== (musicStatement === null) ||
          (musicHolder !== null && !new RegExp(`^${uuid}$`, 'i').test(musicHolder)) ||
          (musicStatement !== null && !new RegExp(`^${uuid}$`, 'i').test(musicStatement)))) ||
      (node !== null && (!(subject?.[2] || literaryOverviewStream) || !/^[A-Za-z0-9_-]{1,64}$/.test(node))) ||
      (cursor !== null &&
        (!subject?.[2] ||
          (node === null && !propertyWindow) ||
          !cursor ||
          cursor.length > 8192 ||
          /[\u0000-\u001f\u007f]/u.test(cursor))) ||
      (property !== null &&
        (!subject?.[2] || !property.trim() || property.length > 256 || /[\u0000-\u001f\u007f]/u.test(property))) ||
      (history !== null && (!literaryPosition || !validLiteraryHistory(history))) ||
      (focus !== null && (!literaryPosition || !/^[A-Za-z0-9:._~-]{1,256}$/u.test(focus))) ||
      (streamProperty !== null &&
        (!(subject?.[2] || literaryOverviewStream) ||
          node === null ||
          !streamProperty.trim() ||
          streamProperty.length > 256 ||
          /[\u0000-\u001f\u007f]/u.test(streamProperty))) ||
      (streamDirection !== null &&
        (!(subject?.[2] || literaryOverviewStream) ||
          node === null ||
          streamProperty === null ||
          !['forward', 'inverse'].includes(streamDirection))) ||
      (streamProperty !== null && streamDirection === null) ||
      (screenReturn &&
        (subject?.[2] !== undefined ||
          (screenCursor !== null &&
            (!screenCursor || screenCursor.length > 8192 || /[\u0000-\u001f\u007f]/u.test(screenCursor))) ||
          (screenSelection !== null && !new RegExp(`^${uuid}$`, 'i').test(screenSelection)) ||
          (screenEntry !== null && !new RegExp(`^${uuid}$`, 'i').test(screenEntry[1]!)) ||
          (screenSelection !== null && screenEntry?.[1]?.toLowerCase() !== screenSelection.toLowerCase()) ||
          (screenSelection === null && screenEntry !== null)))
    )
      return;
    const fullView = isView(subject?.[2]) && subject?.[2] !== 'overview';
    const fragment = url.hash === '' ? '#connections' : url.hash;
    const franchiseReturn = parseWorkFranchiseReturn(fragment);
    const finiteWorkRegion = Boolean(
      subject?.[2] &&
      subject[2] !== 'overview' &&
      isView(subject[2]) &&
      node !== null &&
      streamProperty !== null &&
      streamDirection !== null &&
      (property === null || property === streamProperty) &&
      (fragment === '#work-franchise' ||
        (franchiseReturn?.node === node &&
          franchiseReturn.stream === `${streamDirection === 'inverse' ? 'in' : 'out'}:${streamProperty}`)),
    );
    const organizationReturn = organizationHistoryVisitReturn(fragment);
    if (
      organizationReturn &&
      (!subject ||
        subject[2] !== undefined ||
        organizationReturn.locale !== subject[1] ||
        organizationReturn.context !== selectedContext ||
        organizationReturn.realm !== (selectedRealm ?? undefined))
    )
      return;
    if (
      !(subject?.[2] === 'works' && parseCreditReturn(fragment)) &&
      !(subject?.[2] === 'credits' && node && forwardCreditReturn(fragment)) &&
      fragment !== '#literary-reader' &&
      !bookChaptersReturn &&
      !(subject && !subject[2] && (fragment === editionReadingFragment || fragment === chapterRecordFragment)) &&
      !(subject?.[2] === 'contents' && fragment === bookContentsFragment) &&
      !(subject && !subject[2] && (fragment === '#work-franchise' || parseWorkFranchiseReturn(fragment))) &&
      !(subject?.[2] && (fragment === '#work-franchise' || franchiseReturn !== undefined) && finiteWorkRegion) &&
      !(subject && !subject[2] && organizationHistoryVisitReturn(fragment)) &&
      fragment !== '#connections' &&
      fragment !== '#subject-heading' &&
      !(subject && mediaFragment(url.pathname.split('/')[3]!, subject[2], fragment)) &&
      !(fullView && node !== null && fragment === `#${node}`) &&
      !(subject && !subject[2] && fragment === '#supplied-names') &&
      !(
        subject &&
        fragment.startsWith('#work-parts?') &&
        connectionReturnWindow(fragment.replace('#work-parts?', '#connections?'))
      ) &&
      !(subject && connectionReturnWindow(fragment)) &&
      !(subject && workCastVisitReturn(fragment)) &&
      !(subject && !subject[2] && arcReturn(fragment)) &&
      !(subject && !subject[2] && stepAt(fragment)) &&
      !(subject && summaryReadingReturn(fragment)) &&
      !(subject && !subject[2] && gameReturn) &&
      !(subject?.[2] === 'editions' && gameItemReturn(fragment)?.group === 'release') &&
      !(subject?.[2] === 'characters' && characterReturn(fragment)) &&
      !(subject && (!subject[2] || subject[2] === 'contents') && gameItemReturn(fragment)) &&
      fragment !== '#manga-reader' &&
      !(
        subject &&
        (!subject[2] || subject[2] === 'contents' || subject[2] === 'editions') &&
        parseMangaOccurrenceFromFragment(fragment)
      ) &&
      !(subject && (fragment === '#work-tags' || workTagReturn(fragment))) &&
      !(subject?.[2] === 'people' && personBiography !== undefined) &&
      !(subject && subjectCommunityFragment.test(fragment)) &&
      fragment !== '#screen-episode-list' &&
      screenEntry === null &&
      !recordingStatement &&
      !(subject?.[2] === 'details' && encyclopediaFieldForFragment(fragment) !== undefined) &&
      !(subject?.[2] === 'sources' && fragment === '#subject-sources-heading')
    )
      return;
    // Full Subject views have their own headings. Keep their fragmentless addresses exact.
    return `${url.pathname}${url.search}${fullView ? url.hash : fragment}`;
  } catch {
    return;
  }
}

/** A public return address may restore one admitted Subject or Collection view window. */
export function subjectVisitReturn(value: unknown, locale?: string): string | undefined {
  const release = parseReleaseVisitReturn(value, locale);
  if (release) return release;
  return subjectVisitReturnAt(value, locale, false);
}

/** A correction can return through one public appearance. A Work return never selects a credit for editing. */
export function characterAppearanceOrigin(value: unknown, character: string, locale: string, realm?: string) {
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted) return;
  const url = new URL(accepted, 'https://rezics.invalid');
  const position = characterReturn(url.hash);
  if (
    position?.character !== character ||
    position.performance ||
    subjectDestination.exec(url.pathname)?.[2] !== 'characters' ||
    url.pathname.split('/')[3] === character ||
    (url.searchParams.get('realm') ?? undefined) !== realm
  )
    return;
  return accepted;
}

/** The graph sender's returnTo operand is admitted only as its closed bounded public address. */
export function subjectGraphVisitReturn(value: unknown, locale?: string): string | undefined {
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted) return;
  const url = new URL(accepted, 'https://rezics.invalid');
  return subjectDestination.exec(url.pathname)?.[2] === 'graph' ? accepted : undefined;
}

export function subjectDiscussionReturn(value: unknown, locale?: string): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length > returnAddressCap ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    /[\\\u0000-\u001f\u007f]/u.test(value) ||
    !subjectReturnPathAllowed(value)
  )
    return;
  const url = new URL(value, 'https://rezics.invalid');
  const match = subjectDestination.exec(url.pathname);
  if (
    url.origin !== 'https://rezics.invalid' ||
    (match?.[2] !== 'discussion' && match?.[2] !== 'questions') ||
    (match[2] === 'questions' && url.hash.startsWith('#subject-opening-')) ||
    (locale !== undefined && locale !== match[1]) ||
    (url.hash !== '#subject-community-feed' && !discussionRowFragment.test(url.hash))
  )
    return;
  const keys = [...url.searchParams.keys()];
  if (
    new Set(keys).size !== keys.length ||
    keys.some((key) => {
      if (key === 'sort') return !['newest', 'oldest', 'active'].includes(url.searchParams.get(key) ?? '');
      if (key === 'replyStatus') return !subjectReplyStatus(url.searchParams.get(key));
      if (key === 'placeReturn')
        return (
          match[2] !== 'questions' ||
          !questionListReturn(url.searchParams.get(key), url.searchParams.get('realm') ?? undefined, match[1]!)
        );
      if (key === 'realm')
        return match[2] !== 'questions' || !new RegExp(`^${uuid}$`).test(url.searchParams.get(key) ?? '');
      if (key !== 'communityCursor' && (key !== 'realmsCursor' || match[2] !== 'discussion')) return true;
      const cursor = url.searchParams.get(key);
      return !cursor || cursor.length > 4096;
    })
  )
    return;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** A thread-entry return may target only a real mounted community region on an admitted Subject route. */
export function subjectCommunityVisitReturn(value: unknown, locale?: string): string | undefined {
  const reading = realmReadingReturn(value, locale);
  if (reading) return reading;
  const discussion = subjectDiscussionReturn(value, locale);
  if (discussion) return discussion;
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted) return;
  return subjectCommunityFragment.test(new URL(accepted, 'https://rezics.invalid').hash) || stepAt(accepted)
    ? accepted
    : undefined;
}

/** Bound route search by its fixed fields plus one validated opaque return address and current cursor. */
export function subjectRouteSearchLimit(search: string, cursor?: string): number {
  const parameters = new URLSearchParams(search);
  const via = parameters.get('via');
  const recipeReturn = parameters.getAll('recipeReturn');
  const acceptedVia = parameters.has('via')
    ? via && via.length <= returnAddressCap
      ? subjectVisitReturn(via)
      : undefined
    : parameters.getAll('returnTo').length === 1
      ? subjectGraphVisitReturn(parameters.get('returnTo'))
      : undefined;
  try {
    const currentCursor = cursor && cursor.length <= 8192 ? encodeURIComponent(cursor).length : 0;
    const musicCursor = parameters.get('musicReturnCursor');
    const musicBudget =
      musicCursor &&
      musicCursor.length <= 4096 &&
      parameters.has('musicReturnStream') &&
      parameters.has('musicReturnDigest') &&
      parameters.has('musicReturnRevision')
        ? encodeURIComponent(musicCursor).length
        : 0;
    const recipeReturnBudget = recipeReturn.length === 1 && recipeReturn[0]!.length <= 8192 ? 8192 : 0;
    return (
      2048 +
      (acceptedVia ? encodeURIComponent(acceptedVia).length : 0) +
      recipeReturnBudget +
      currentCursor +
      musicBudget
    );
  } catch {
    return 2048;
  }
}

export function connectionReturnHref(
  id: string,
  label: string,
  locale: string,
  realm?: string,
  window?: ConnectionReturnWindow,
): string {
  const url = new URL(subjectHref({ id, label }, locale).href, 'https://rezics.invalid');
  if (realm) url.searchParams.set('realm', realm);
  return `${url.pathname}${url.search}${window ? connectionWindowFragment(window) : '#connections'}`;
}

export function zoneVisitReturn(value: unknown, locale?: string): string | undefined {
  if (typeof value !== 'string' || value.length > returnAddressCap) return;
  const separator = value.indexOf('#');
  if (separator < 0) return parseZoneVisitReturn(value, locale);
  const base = value.slice(0, separator);
  const fragment = value.slice(separator);
  const zone = parseZoneVisit(base.split('?', 1)[0]!, locale);
  if (zone?.target.kind !== 'subject' || !mediaFragment(zone.target.subject, zone.target.view, fragment)) return;
  // Retain at most one list from this Zone. The Zone shell checks current navigation again on arrival.
  const accepted = zoneSubjectVisitReturn(base, zone.target.subject, zone.locale);
  return accepted && accepted + fragment;
}

/** Keep the actual public view of this Subject. A previous inbound visit is never the origin of a new hop. */
export function subjectReadingOrigin(current: string, fallback: string, locale: string): string | undefined {
  const expected = new URL(fallback, 'https://rezics.invalid');
  const identity = subjectDestination.exec(expected.pathname);
  if (!identity || identity[1] !== locale) return;
  const admitted = subjectVisitReturn(current, locale);
  if (admitted) {
    const source = new URL(admitted, expected);
    if (!identity[2] && source.hash.startsWith('#video?') && !expected.searchParams.has('realm')) {
      const zone = parseZoneVisit(source.pathname, locale);
      if (zone?.target.kind === 'subject' && zone.target.subject === expected.pathname.split('/')[3]) return admitted;
    }
    const actual = subjectDestination.exec(source.pathname);
    if (
      actual &&
      actual[2] === identity[2] &&
      source.pathname.split('/')[3] === expected.pathname.split('/')[3] &&
      source.searchParams.get('realm') === expected.searchParams.get('realm')
    ) {
      if (!actual[2] && !current.includes('#')) source.hash = 'subject-heading';
      return subjectVisitReturn(source.pathname + source.search + source.hash, locale);
    }
  }
  if (!identity[2]) expected.hash = 'subject-heading';
  return subjectVisitReturn(expected.pathname + expected.search + expected.hash, locale);
}

/** Only ordinary links between two different Subjects receive the shared reader return. */
export function crossSubjectLink(pathname: string, id: string, locale: string) {
  const destination = subjectDestination.exec(pathname);
  return destination?.[1] === locale && pathname.split('/')[3] !== id && (!destination[2] || isView(destination[2]));
}

export function withSubjectVisitReturn(href: string, value: string, locale: string): string {
  const via = subjectVisitReturn(value, locale);
  if (!via || !/^\/[^/]+\/subjects\//.test(href)) return href;
  const url = new URL(href, 'https://rezics.invalid');
  const existing = url.searchParams.getAll('via');
  if (existing.length === 1 && subjectVisitReturn(existing[0], locale)) return href;
  url.searchParams.set('via', via);
  return `${url.pathname}${url.search}${url.hash}`;
}

export function subjectVisitReturnHref(
  subject: { id: string; label: string },
  locale: string,
  returnHref: string,
): string {
  return withSubjectVisitReturn(subjectHref(subject, locale).href, returnHref, locale);
}
