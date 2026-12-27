import { realmCatalogueReturnHref } from '../../search/realm-catalogue-handoff';
import { realmHomePath } from '../realm-destination';
import type { RealmHome } from '../realm-page-model';
import { parseRealmView, realmVisit } from '../realm-community/views';
import { realmReadingReturn } from '../realm-reading-return';
import { pollDirectoryCursor, pollDirectoryStatus } from '../realm-community/polls-address';
import { managedAddress } from '../realm-community/managed-address';
import { linkedSubjectAddress } from '../realm-community/linked-subject-address';

export const sections = [
  'overview',
  'community',
  'bans',
  'moderation',
  'publishing',
  'classification',
  'schedule',
  'settings',
  'appearance',
  'lifecycle',
] as const;
export type Section = (typeof sections)[number];

export function managementSearch(input: Record<string, unknown>) {
  const section = sections.find((value) => value === input.section);
  return {
    ...(input.section === undefined ? {} : { section: section ?? ('invalid' as const) }),
    ...(typeof input.from === 'string' ? { from: input.from } : {}),
  };
}

type Identity = Pick<RealmHome, 'id' | 'address'>;

export function realmReturnPath(realm: Identity, locale: string) {
  return `/${locale}${realmHomePath(realm.id, realm.address)}`;
}

/** Only public reading coordinates for this exact Realm survive a workspace visit. */
export function managementOrigin(value: unknown, realm: Identity, locale: string): string | undefined {
  if (typeof value !== 'string' || value.length > 32768 || /[\\\u0000-\u0020\u007f]/u.test(value)) return;
  const path = value.split(/[?#]/u, 1)[0]!;
  const byId = `/${locale}${realmHomePath(realm.id)}`;
  const named = realmReturnPath(realm, locale);
  const prefix = `/${locale}/realms/by-address/`;
  if (path !== byId && !(realm.address && path.startsWith(prefix) && path.toLowerCase() === named.toLowerCase()))
    return;
  const url = new URL(value, 'https://rezics.invalid');
  const params = url.searchParams;
  if (new Set(params.keys()).size !== params.size) return;
  if (params.has('view') && !parseRealmView(params.get('view'))) return;
  const visit = realmVisit(value);
  params.delete('view');
  if (visit.view === 'polls') {
    for (const [key, operand] of params) {
      if (key === 'pollCursor' && pollDirectoryCursor(operand)) continue;
      if (key === 'pollStatus' && pollDirectoryStatus(operand)) continue;
      return;
    }
    return url.hash ? undefined : value;
  }
  if (visit.view === 'classification') {
    if (params.has('source')) return !url.hash && managedAddress(params) ? value : undefined;
    if (linkedSubjectAddress(params).expired) return;
    for (const key of params.keys()) if (!['subject', 'type', 'threadCursor', 'directoryCursor'].includes(key)) return;
    return url.hash ? undefined : value;
  }
  if (visit.view === 'catalogue') {
    if (!params.size && url.hash === '#realm-catalogue-works') return value;
    // Validate the filter against the ID even when the original URL used a human-readable address.
    if (realmCatalogueReturnHref(byId + value.slice(path.length), locale)) return value;
  }
  if (realmReadingReturn(visit.sourceHref, locale)) return value;
}

export type RealmPermissions = { manage: boolean; bans: boolean; reports: boolean; discussions: boolean };

export function permittedSections(
  permissions: RealmPermissions,
  hasSchedule: boolean,
  hasCatalogue: boolean,
  hasClassification = false,
): Section[] {
  const { manage, bans, reports, discussions } = permissions;
  if (!manage && !bans && !reports && !discussions) return [];
  return sections.filter((section) => {
    switch (section) {
      case 'overview':
        return true;
      case 'bans':
        return bans;
      case 'moderation':
        return reports || discussions;
      case 'classification':
        return manage && hasClassification;
      case 'publishing':
        return manage && hasCatalogue;
      case 'schedule':
        return manage && hasSchedule;
      default:
        return manage;
    }
  });
}
